import { describe, expect, it } from "vitest";
import { resolveIncludes } from "../shell/wgsl/include";
import { compute, createBuffer, hasGpu, testDevice } from "../testing/gpu";
import { relativitySnippets } from "./snippets";
import { movingTexture, shiftSampler, shiftTexture } from "./shift-texture";
import { MOVING_IN_LOG_MAX, movingShift, shiftOf } from "./spectrum";
import { type V3, lookBack } from "./worldline";

const vec = (v: readonly number[]): string => `vec3f(${v.map((x) => x.toFixed(4)).join()})`;

/** Runs WGSL that fills `out` once. */
async function run(size: number, body: string): Promise<Float32Array> {
  const out = await createBuffer(16 * size, "storage");
  const code = resolveIncludes(
    `@group(0) @binding(0) var<storage, read_write> out: array<vec4f>;
@group(0) @binding(1) var shifts: texture_2d<f32>;
@group(0) @binding(2) var shifts_sampler: sampler;
@group(0) @binding(3) var moving_shifts: texture_2d<f32>;
#include "relativity/spectral"
#include "relativity/motion"
@compute @workgroup_size(1)
fn main() {
  out[0].w = (shift_row(0.5, 0.0).x + moving_row(0.5, 0.5, 0.0).x) * 0.0;
${body}
}`,
    relativitySnippets,
  );
  const device = await testDevice();
  const bindings = {
    0: out,
    1: shiftTexture(device).createView(),
    2: shiftSampler(device),
    3: movingTexture(device).createView(),
  };
  return compute([{ code, entryPoint: "main", bindings, workgroups: 1 }], out);
}

describe.skipIf(!hasGpu)("special relativity in the shaders", () => {
  // A wheel (radius 0.4, driving towards −z on board) under way along v, whose axle is seen from
  // the camera at the origin at `foot` + 0.4 up. Everything is computed here in the city's frame,
  // from the wheel's path alone, and compared with what the shader computes on board.
  const v: V3 = [0, 0, -0.8];
  const foot: V3 = [3, -1.6, -7];
  const angle = 0.7;
  const rim: V3[] = [
    [0.9, 0.8, 0],
    [0.9, 0.4, 0.4],
    [-0.9, 0.1, -0.2],
  ];
  const beta = 0.8;
  const gamma = 1 / 0.6;
  /** Where a rim point is at its time tau on board, as an event (t, x, y, z) in the city. */
  const event = (p: V3, tau: number): number[] => {
    const a = angle + (beta * tau) / 0.4;
    const [y, z] = [p[1] - 0.4, p[2]];
    // The top of a wheel moves the way it drives, towards −z.
    const [y1, z1] = [0.4 + y * Math.cos(a) + z * Math.sin(a), z * Math.cos(a) - y * Math.sin(a)];
    const t0 = -Math.hypot(...foot);
    return [
      t0 + gamma * (tau - beta * z1),
      foot[0] + p[0],
      foot[1] + y1,
      foot[2] + gamma * (z1 - beta * tau),
    ];
  };
  /** When, on board, the light sets out that arrives at the time `at`: by bisection. */
  const leaves = (p: V3, at: number): number => {
    let [lo, hi] = [-200, 200];
    for (let i = 0; i < 80; i++) {
      const mid = (lo + hi) / 2;
      const [t, x, y, z] = event(p, mid);
      if (t + Math.hypot(x, y, z) < at) lo = mid;
      else hi = mid;
    }
    return lo;
  };
  const probe = (p: V3, what: string): string => `{
  let ship = aboard(${vec(foot)}, ${vec(v)});
  let turn = mat3x3f(1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0);
  let s = wheel_seen(ship, ${vec(p)}, vec3f(${p[0].toFixed(4)}, 0.4, 0.0), ${angle}, turn);
  ${what}
}`;

  it("puts every point of a rolling wheel where its light set out", async () => {
    const got = await run(
      rim.length,
      rim
        .map((p, i) =>
          probe(
            p,
            `out[${i}] = vec4f(${vec(foot)} + ashore(ship, s.at.x, s.tau), sent_shift(ship, s.at.x, s.at.w));`,
          ),
        )
        .join("\n"),
    );
    rim.forEach((p, i) => {
      const tau = leaves(p, 0);
      event(p, tau)
        .slice(1)
        .forEach((x, a) => expect(got[4 * i + a]).toBeCloseTo(x, 3));
      // The Doppler factor is how much faster its clock is seen to run.
      const h = 1e-4;
      const own = Math.sqrt(1 - (beta * Math.hypot(p[1] - 0.4, p[2])) ** 2 / 0.16);
      const D = ((leaves(p, h) - leaves(p, -h)) / (2 * h)) * own;
      expect(got[4 * i + 3] / D).toBeCloseTo(1, 3);
    });
  });

  it("gives every point of a wheel the sunlight that reaches it", async () => {
    const sun: V3 = [0.48, 0.64, -0.6];
    const got = await run(
      rim.length,
      rim
        .map((p, i) =>
          probe(
            p,
            `let whole = received(${vec(sun)}, ship.v);
  let here = received(whole.xyz, s.at.w);
  out[${i}] = vec4f(whole.w * here.w, here.xyz);`,
          ),
        )
        .join("\n"),
    );
    rim.forEach((p, i) => {
      // How fast the crests of a wave from the sun, t + s·x = const, pass by on its own clock.
      const crest = (tau: number): number => {
        const [t, ...x] = event(p, tau);
        return t + x.reduce((n, c, a) => n + c * sun[a], 0);
      };
      const [tau, h] = [leaves(p, 0), 1e-4];
      const own = Math.sqrt(1 - (beta * Math.hypot(p[1] - 0.4, p[2])) ** 2 / 0.16);
      expect(got[4 * i] / ((crest(tau + h) - crest(tau - h)) / (2 * h * own))).toBeCloseTo(1, 3);
      expect(Math.hypot(...got.slice(4 * i + 1, 4 * i + 4))).toBeCloseTo(1, 3);
    });
  });

  it("puts every point of a stiff thing where lookBack() says it was", async () => {
    const [w, g]: [V3, number] = [[0.6, 0, -0.5], 1 / Math.sqrt(1 - 0.61)];
    const o: V3 = [4, -1, -9];
    const corners: V3[] = [
      [0, 0, 0],
      [2, 1, 0.5],
      [-1.5, 0.4, -2],
    ];
    const got = await run(
      corners.length,
      corners
        .map(
          (c, i) => `{
  let ship = aboard(${vec(o)}, ${vec(w)});
  out[${i}] = vec4f(${vec(o)} + ashore(ship, ${vec(c)}, sets_out(ship, ${vec(c)})), 0.0);
}`,
        )
        .join("\n"),
    );
    const far = Math.hypot(...o);
    corners.forEach((c, i) => {
      // Contracted along w, and carried on from when the origin was at o until now.
      const along = (c[0] * w[0] + c[1] * w[1] + c[2] * w[2]) * ((1 / g - 1) / 0.61);
      const now = c.map((x, a) => o[a] + x + along * w[a] + far * w[a]) as unknown as V3;
      const s = lookBack(now, w);
      now.forEach((x, a) => expect(got[4 * i + a]).toBeCloseTo(x - w[a] * s, 3));
    });
  });

  it("shifts colours as shiftOf() does, and leaves them alone at rest", async () => {
    const Ds = [1, 1.2, 2, 0.8, 0.5];
    const bands = [0.7, 0.3, 0.1, 0.5, 0.2, 0];
    const got = await run(
      Ds.length,
      Ds.map(
        (D, i) =>
          `out[${i}] = vec4f(shifted_light(${vec(bands.slice(0, 3))}, vec2f(0.5, 0.2), 0.0, ${D.toFixed(3)}, 0.0), 0.0);`,
      ).join("\n"),
    );
    Ds.forEach((D, i) => {
      const { columns } = shiftOf(D);
      for (let c = 0; c < 3; c++) {
        // Colours beyond what the screen can show are cut off at 0.
        const want = Math.max(
          0,
          bands.reduce((s, b, j) => s + b * columns[j][c], 0),
        );
        expect(Math.abs(got[4 * i + c] - (D === 1 ? bands[c] : want))).toBeLessThan(0.02);
      }
    });
  });

  it("shifts light twice for things that move", async () => {
    const bands = [0.7, 0.3, 0.1, 0.5, 0.2];
    const pairs = [
      [1, 1],
      [0.6, 2],
      [1.8, 0.7],
    ];
    const got = await run(
      pairs.length,
      pairs
        .map(
          ([D, got], i) =>
            `out[${i}] = vec4f(moving_light(${vec(bands.slice(0, 3))}, vec2f(0.5, 0.2), ${D.toFixed(3)}, ${got.toFixed(3)}, 1.0, 1.0), 0.0);`,
        )
        .join("\n"),
    );
    pairs.forEach(([D, into], i) => {
      const both = ((Math.log(D * into) + Math.log(24)) / (2 * Math.log(24))) * 255;
      const inward = (25 * Math.log(into)) / MOVING_IN_LOG_MAX;
      const s = movingShift(Math.round(both), Math.round(inward));
      for (let c = 0; c < 3; c++) {
        const want = Math.max(
          0,
          Math.exp(s.logWhite) * bands.reduce((n, b, j) => n + b * s.columns[j][c], 0),
        );
        expect(Math.abs(got[4 * i + c] - want)).toBeLessThan(0.04 + 0.12 * want);
      }
    });
  });
});
