import { describe, expect, it } from "vitest";
import { resolveIncludes } from "../shell/wgsl/include";
import { compute, createBuffer, hasGpu, testDevice } from "../testing/gpu";
import { curvedSnippets } from "../render/curved/shaders";
import { movingTexture, shiftSampler, shiftTexture } from "./shift-texture";
import { MOVING_IN_LOG_MAX, WARM_THINGS_SEND, luminance, movingShift, shiftOf } from "./spectrum";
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
#include "curved/sunmap"
@compute @workgroup_size(1)
fn main() {
  out[0].w = (shift_row(0.5, 0.0).x + moving_row(0.5, 0.5, 0.0).x) * 0.0;
${body}
}`,
    curvedSnippets,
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
  let ship = aboard(${vec(foot)}, ${vec(v)}, Laws(true, true));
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

  it("finds that time for the whole rim at 0.95 c, wherever the car is", async () => {
    const places: V3[] = [
      [0.5, -1.6, -3],
      [0.5, -1.6, 3],
      [2, -1.6, 0],
    ];
    const got = await run(
      places.length,
      places
        .map(
          (o, i) => `{
  let ship = aboard(${vec(o)}, vec3f(0.0, 0.0, -0.95), Laws(true, true));
  let turn = mat3x3f(1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0);
  var worst = 0.0;
  for (var j = 0; j < 400; j++) {
    let a = 0.27 * f32(j);
    let s = wheel_seen(ship, vec3f(0.9, 0.4 + 0.4 * cos(a), 0.4 * sin(a)), vec3f(0.9, 0.4, 0.0), 0.0, turn);
    worst = max(worst, abs(s.tau - sets_out(ship, s.at.x)));
  }
  out[${i}] = vec4f(worst);
}`,
        )
        .join("\n"),
    );
    places.forEach((_, i) => expect(got[4 * i]).toBeLessThan(1e-4));
  });

  it("drops the shadow of a rolling wheel where the light it stopped is missing", async () => {
    const sun: V3 = [0.48, 0.64, -0.6];
    const up: V3 = [0, 1, 0];
    const got = await run(
      rim.length,
      rim
        .map((p, i) =>
          probe(
            p,
            `let here = received(${vec(sun)}, ship.v).xyz;
  // The wheel turns meanwhile, so its height does too: a few rounds settle it.
  var x = s.at.x;
  for (var i = 0; i < 30; i++) {
    let when = blocks_when(ship, x, here, ${vec(up)});
    x = on_wheel(${vec(p)}, vec3f(${p[0].toFixed(4)}, 0.4, 0.0), ${angle} + 0.8 * when / 0.4, 0.8).x;
  }
  out[${i}] = vec4f(casts_at(ship, ${vec(foot)}, x, here, ${vec(sun)}, ${vec(up)}), 0.0);`,
          ),
        )
        .join("\n"),
    );
    rim.forEach((_, i) => {
      const q = [...got.slice(4 * i, 4 * i + 3)];
      // The spot of the ground that this casts a shadow on if everything stands still, and when the
      // light left it that is in the picture.
      const height = q[1] - foot[1];
      const way = height / sun[1];
      const spot = q.map((x, a) => x - way * sun[a]);
      const seen = -Math.hypot(...spot);
      // Back along the sunlight that should have got there: the wheel has to be in its way.
      const miss = (tau: number): number => {
        const [t, x, y, z] = event(rim[i], tau);
        const s = (y - foot[1]) / sun[1];
        return Math.hypot(t - (seen - s), x - spot[0] - s * sun[0], z - spot[2] - s * sun[2]);
      };
      let best = 0;
      for (let tau = -30; tau < 30; tau += 0.01) if (miss(tau) < miss(best)) best = tau;
      for (let h = 0.01; h > 1e-6; h /= 2)
        for (const tau of [best - h, best + h]) if (miss(tau) < miss(best)) best = tau;
      expect(miss(best)).toBeLessThan(1e-3);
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

  it("adds up the light from all around as a moving surface gets it", async () => {
    const cases: [n: V3, v: V3][] = [
      [
        [0, 1, 0],
        [0, 0, 0],
      ],
      [
        [0, 1, 0],
        [0, 0, -0.95],
      ],
      [
        [0, 0, -1],
        [0, 0, -0.95],
      ],
      [
        [0, 0, 1],
        [0, 0, -0.95],
      ],
      [
        [0.6, 0, 0.8],
        [0.5, 0, -0.3],
      ],
    ];
    const got = await run(
      cases.length,
      cases
        .map(
          ([n, v], i) =>
            `out[${i}] = vec4f(received_around(motion_past(${vec(n)}, ${vec(v)})), 0.0, 0.0);`,
        )
        .join("\n"),
    );
    cases.forEach(([n, v], i) => {
      const g = 1 / Math.sqrt(1 - v[0] ** 2 - v[2] ** 2);
      // Over the half of the sky that the surface faces, evenly in cos² θ, so weighted as it shines.
      const [a, b]: [V3, V3] =
        n[1] === 1
          ? [
              [1, 0, 0],
              [0, 0, 1],
            ]
          : [
              [0, 1, 0],
              [-n[2], 0, n[0]],
            ];
      const N = 400;
      let [i4, i5] = [0, 0];
      for (let j = 0; j < N; j++)
        for (let k = 0; k < N; k++) {
          const c = Math.sqrt((j + 0.5) / N);
          const s = Math.sqrt(1 - c * c);
          const ph = (2 * Math.PI * (k + 0.5)) / N;
          const from = n.map((x, m) => c * x + s * (Math.cos(ph) * a[m] + Math.sin(ph) * b[m]));
          const D = 1 / (g * (1 - from[0] * v[0] - from[1] * v[1] - from[2] * v[2]));
          i4 += D ** 4 / N ** 2;
          i5 += D ** 5 / N ** 2;
        }
      const [shift, beam] = got.slice(4 * i, 4 * i + 2);
      expect(shift / (i5 / i4)).toBeCloseTo(1, 2);
      expect((shift ** 2 * beam) / i4).toBeCloseTo(1, 2);
    });
  });

  it("composes the way of a wheel's rim with that of the car", async () => {
    const [v, source]: [V3, V3] = [
      [0.3, 0, -0.7],
      [0.48, 0.64, -0.6],
    ];
    const ws: V3[] = [
      [0, 0, 0],
      [0.3, 0, -0.7],
      [-0.3, 0, 0.7],
      [0, 0.76, 0],
    ];
    const got = await run(
      ws.length,
      ws
        .map(
          (w, i) => `{
  let here = received(received(${vec(source)}, ${vec(v)}).xyz, ${vec(w)});
  let past = composed(${vec(v)}, ${vec(w)});
  let whole = received(${vec(source)}, ${vec(v)}).w * here.w;
  out[${i}] = vec4f(dot(past, past),
    whole * (1.0 - dot(past, here.xyz)) / sqrt(1.0 - dot(past, past)), 0.0, 0.0);
}`,
        )
        .join("\n"),
    );
    ws.forEach((w, i) => {
      const [v2, w2] = [v, w].map((x) => x.reduce((s, c) => s + c * c, 0));
      const both = 1 + v.reduce((s, c, m) => s + c * w[m], 0);
      expect(got[4 * i]).toBeCloseTo(1 - ((1 - v2) * (1 - w2)) / both ** 2, 4);
      // Both shifts together are that of the composed velocity: D = 1 / (γ (1 − v cos ψ)).
      expect(got[4 * i + 1]).toBeCloseTo(1, 3);
    });
  });

  it("adds up the warmth of all that stands around, as a moving surface shows it", async () => {
    const head = Math.sqrt((1 + 0.8) / (1 - 0.8));
    const cases: [speed: number, up: number, d: number][] = [
      [0.8, 1, head],
      [0.8, 0.5, head],
      [0.8, 0, head],
      [0.7, 1, Math.sqrt(1.7 / 0.3)],
      [0.9, 0.7, Math.sqrt(19)],
      [0.3, 1, 7],
      [0.3, 0, 7],
      [0.02, -1, 8],
    ];
    const got = await run(
      cases.length,
      cases
        .map(
          ([v, up, d], i) =>
            `out[${i}] = vec4f(heat_around(vec2f(${(v * up).toFixed(5)}, ${(v * v).toFixed(5)}), ${d.toFixed(4)}, 1.0), 0.0);`,
        )
        .join("\n"),
    );
    cases.forEach(([v, up, d], i) => {
      // Rings round the way ahead, each with a shift of its own.
      const N = 300;
      let want = 0;
      for (let j = 0; j < N; j++) {
        const c = 1 - (2 * (j + 0.5) ** 2) / N ** 2;
        const s = Math.sqrt(1 - c * c);
        let falls = 0;
        for (let q = 0; q < 180; q++)
          falls +=
            Math.max(
              0,
              up * c + Math.sqrt(1 - up * up) * s * Math.cos((q + 0.5) * (Math.PI / 90)),
            ) / 90;
        const shift = shiftOf((d * Math.sqrt(1 - v * v)) / (1 - v * c));
        const light = (luminance(shift.columns[6]) * Math.exp(shift.logWhite)) / WARM_THINGS_SEND;
        want += (falls * light * 4 * (j + 0.5)) / N ** 2;
      }
      expect(Math.abs(luminance(got.slice(4 * i, 4 * i + 3)) / want - 1), `${i}`).toBeLessThan(
        0.12,
      );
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
  let ship = aboard(${vec(o)}, ${vec(w)}, Laws(true, true));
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

  it("shows a stiff thing without the delay of light, without its contraction, or without both", async () => {
    const [w, g]: [V3, number] = [[0.6, 0, -0.5], 1 / Math.sqrt(1 - 0.61)];
    const o: V3 = [4, -1, -9];
    const c: V3 = [-1.5, 0.4, -2];
    const ways = [
      { delay: false, contraction: true },
      { delay: true, contraction: false },
      { delay: false, contraction: false },
    ];
    const got = await run(
      ways.length,
      ways
        .map(
          ({ delay, contraction }, i) => `{
  let ship = aboard(${vec(o)}, ${vec(w)}, Laws(${delay}, ${contraction}));
  let x = as_built(ship, ${vec(c)});
  out[${i}] = vec4f(${vec(o)} + ashore(ship, x, sets_out(ship, x)), 0.0);
}`,
        )
        .join("\n"),
    );
    ways.forEach(({ delay, contraction }, i) => {
      const along = contraction
        ? (c[0] * w[0] + c[1] * w[1] + c[2] * w[2]) * ((1 / g - 1) / 0.61)
        : 0;
      // With the delay, o is where the origin was when its light set out.
      const since = delay ? Math.hypot(...o) : 0;
      const now = c.map((x, a) => o[a] + x + (along + since) * w[a]) as unknown as V3;
      const s = delay ? lookBack(now, w) : 0;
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
