import { describe, expect, it } from "vitest";
import { resolveIncludes } from "../shell/wgsl/include";
import { compute, createBuffer, hasGpu, shaderErrors } from "../testing/gpu";
import { type Bubble, type Vec3, trace } from "./geometry";
import { PARAMS_LENGTH, packParams } from "./params";
import { snippets, viewShader } from "./shaders";
import probe from "./testing/probe.wgsl?raw";

/** The stage as the case sets it up, for a camera at `at` that drifts with space. */
interface Setup {
  readonly bubble: Bubble;
  readonly at: Vec3;
  readonly halfWidth?: number;
  readonly ship?: number;
}

/** What the shipped shader finds for rays that start with these q. */
async function follow({ bubble, at, halfWidth = 0, ship = 0 }: Setup, starts: readonly Vec3[]) {
  const data = new Float32Array(PARAMS_LENGTH);
  const frame = [
    [0, 0, 0, 1],
    [1, 0, 0, 0],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
  ];
  packParams(data, {
    ...{
      bubble,
      at,
      frame,
      halfWidth,
      ship,
      shipAt: [0.96, 0, -0.48],
      track: 0,
      grid: halfWidth > 0,
    },
    ...{ fx: 1, fy: 1, pixel: 1e-3, stepScale: 0.3 },
    ...{ doppler: true, beaming: true, exposure: 1, glow: 0, brightness: 1 },
  });
  const params = await createBuffer(data, "uniform");
  const input = await createBuffer(new Float32Array(starts.flatMap((q) => [...q, 0])), "storage");
  const output = await createBuffer(starts.length * 48, "storage");
  const pass = {
    code: resolveIncludes(probe, snippets),
    entryPoint: "probe",
    bindings: { 0: params, 1: input, 2: output },
    workgroups: Math.ceil(starts.length / 64),
  };
  const raw = await compute([pass], output);
  for (const b of [params, input, output]) b.destroy();
  return starts.map((_, i) => {
    const x = raw.subarray(12 * i, 12 * i + 12);
    return {
      q: [x[0], x[1], x[2]] as Vec3,
      sent: x[3],
      at: [x[4], x[5], x[6]] as Vec3,
      what: x[7],
      crossed: [...x.subarray(8, 12)],
    };
  });
}

const unit = (q: Vec3): Vec3 => q.map((x) => x / Math.hypot(...q)) as Vec3;
const between = (a: Vec3, b: Vec3) => Math.hypot(...a.map((x, i) => x - b[i]));

/** Evenly spread directions. */
const directions = Array.from({ length: 600 }, (_, i): Vec3 => {
  const z = 1 - (2 * (i + 0.5)) / 600;
  const around = i * Math.PI * (3 - Math.sqrt(5));
  const s = Math.sqrt(1 - z * z);
  return [z, s * Math.cos(around), s * Math.sin(around)];
});

const base: Bubble = { v: 2, radius: 2, sigma: 2 };
const setups: Record<string, Setup> = {
  "the ship": { bubble: base, at: [0, 0, 0] },
  "behind the ship": { bubble: base, at: [-1.1, 0, 0.4] },
  "on board below light speed": { bubble: { ...base, v: 0.6 }, at: [0, 0.2, 0] },
  "on board at light speed": { bubble: { ...base, v: 1 }, at: [0, 0.2, 0] },
  "on board at 10 c": { bubble: { ...base, v: 10 }, at: [0, 0, 0] },
  "a sharp wall": { bubble: { v: 3, radius: 4, sigma: 6 }, at: [0, 1, 0] },
  "a soft wall": { bubble: { v: 2, radius: 1, sigma: 1 }, at: [0, 0, 0] },
  "outside, before it comes": { bubble: base, at: [9, -9, 0.6] },
  "outside, as it passes": { bubble: base, at: [0, -9, 0.6] },
  "outside, after it": { bubble: base, at: [-20, -9, 0.6] },
  "inside the wall": { bubble: base, at: [1.5, 1.2, 0] },
};

describe.skipIf(!hasGpu)("the warp drive's shaders", () => {
  it("compile", async () => {
    expect(await shaderErrors(resolveIncludes(probe, snippets))).toEqual([]);
    expect(await shaderErrors(viewShader)).toEqual([]);
  });

  /**
   * Errors are given as the change of aim that would explain them (backward error): near the horizon a
   * tiny change of aim turns a ray right round.
   */
  it.each(Object.entries(setups))(
    "follow light as exactly as a pixel needs from %s",
    async (_, s) => {
      const got = await follow(s, directions);
      const fine = { scale: 0.05, maxSteps: 20000 };
      const errors = directions.flatMap((d, i) => {
        const exact = trace(s.bubble, s.at, d, fine);
        // Hangs at the horizon, or nearly: black either way.
        if (!exact.out || Math.hypot(...exact.end.q) > 1e4) {
          expect(got[i].sent).toBeGreaterThan(5e3);
          return [];
        }
        const end = unit(exact.end.q);
        const turn = [0, 1, 2].map((c) => {
          const near = d.map((x, j) => x + (j === c ? 1e-6 : 0)) as Vec3;
          return between(unit(trace(s.bubble, s.at, near, fine).end.q), end) / 1e-6;
        });
        const spread = 1 + Math.max(...turn);
        const colour = Math.abs(Math.log(got[i].sent / Math.hypot(...exact.end.q)));
        return [Math.max(between(unit(got[i].q), end), colour) / spread];
      });
      expect(errors.length).toBeGreaterThan(400);
      // A pixel is about 1e-3 rad.
      expect(Math.max(...errors)).toBeLessThan(2e-4);
    },
  );
});

describe.skipIf(!hasGpu)("what stands along the track", () => {
  const still: Setup = { bubble: { ...base, v: 0 }, at: [0, 0, 0], halfWidth: 3 };

  it("is where it should be without a bubble", async () => {
    const [left, down, gap] = await follow(still, [[0, 1, 0], unit([0.1, 0, -1]), [1, 1, 0.05]]);
    expect(left.what).toBe(2);
    left.at.forEach((x, i) => expect(x).toBeCloseTo([0, 2.5, 0][i], 4));
    expect(down.what).toBe(1);
    expect(down.crossed[0]).toBeCloseTo(0.3, 4);
    expect(down.crossed[2]).toBeCloseTo(Math.hypot(0.3, 3), 4);
    expect(down.crossed[3]).toBeCloseTo(1, 5);
    expect(gap.what).toBe(1);
  });

  it("is seen where it was when its light left, from a moving bubble", async () => {
    // Sideways, light needs 2.5 to come from the beacon. On board nothing bends it, but the bubble
    // carries the light along with it for the first 2 or so of that.
    const moving = { ...still, bubble: { ...base, v: 0.2 } };
    const [side] = await follow(moving, [[0, 1, 0]]);
    expect(side.what).toBe(2);
    const { path, times } = trace(moving.bubble, [0, 0, 0], [0, 1, 0], {
      scale: 0.05,
      keepPath: true,
    });
    const last = path!.findIndex((p) => p[1] > 2.5);
    expect(side.at[0]).toBeCloseTo(path![last][0] - 0.2 * times![last], 1);
  });

  it("includes the ship, which keeps its colour on board and is bluer from ahead", async () => {
    const at: Vec3 = [0.96, 0, 1];
    const [ship] = await follow({ bubble: base, at, ship: 0.4 }, [[0, 0, -1]]);
    expect(ship.what).toBe(3);
    expect(ship.sent).toBeCloseTo(1, 1);
    // From 12 ahead, rays that fan out over the bubble. Straight ahead the light gains 1 / (1 − v).
    const fan = Array.from({ length: 200 }, (_, i) => unit([-1, 0, (i - 100) / 600]));
    const from = (v: number) => follow({ bubble: { ...base, v }, at: [12, 0, 0], ship: 0.4 }, fan);
    const seen = (await from(0.5)).filter((x) => x.what === 3);
    expect(seen.length).toBeGreaterThan(3);
    for (const { sent } of seen) expect(Math.abs(1 / sent - 2)).toBeLessThan(0.1);
    // Faster than light, it comes to those ahead without warning.
    expect((await from(2)).filter((x) => x.what === 3)).toEqual([]);
  });
});
