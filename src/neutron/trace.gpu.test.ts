import { describe, expect, it } from "vitest";
import type { Vec3 } from "../shell/motion";
import { resolveIncludes } from "../shell/wgsl/include";
import { compute, createBuffer, hasGpu, shaderErrors } from "../testing/gpu";
import { PARAMS_LENGTH, packParams } from "./params";
import { snippets, viewShader } from "./shaders";
import { clockRate, followRay, groundSpeed } from "./star";
import probe from "./testing/probe.wgsl?raw";

interface Setup {
  readonly radius: number;
  readonly at: Vec3;
  readonly omega?: number;
  readonly bending?: boolean;
}

/** What the shipped shader finds for rays seen in these directions by someone held in place. */
async function follow({ radius, at, omega = 0, bending = true }: Setup, starts: readonly Vec3[]) {
  const data = new Float32Array(PARAMS_LENGTH);
  const spot = { colatitude: 1, longitude: 0, size: 0.1, kelvin: 1e6 };
  packParams(data, {
    ...{ radius, at, omega, bending, turned: 0, doppler: true, exposure: 1, paint: "none" },
    ...{ frame: [0, 0, 0, 0].map(() => [0, 0, 0, 1]), fx: 1, fy: 1, pixel: 1e-3, stepScale: 1 },
    ...{ kelvin: 1e5, spots: [spot, spot], tuned: 1, gain: 1 },
  });
  const params = await createBuffer(data, "uniform");
  const input = await createBuffer(new Float32Array(starts.flatMap((q) => [...q, 0])), "storage");
  const output = await createBuffer(starts.length * 32, "storage");
  const pass = {
    code: resolveIncludes(probe, snippets),
    entryPoint: "probe",
    bindings: { 0: params, 1: input, 2: output },
    workgroups: Math.ceil(starts.length / 64),
  };
  const raw = await compute([pass], output);
  for (const b of [params, input, output]) b.destroy();
  return starts.map((_, i) => {
    const x = raw.subarray(8 * i, 8 * i + 8);
    return { d: [x[0], x[1], x[2]] as Vec3, hit: x[3] === 1, delay: x[4], shift: x[5] };
  });
}

/** Directions all round, given by the angle from the star's middle. */
const AIMS = Array.from({ length: 900 }, (_, i) => (Math.PI * (i + 0.5)) / 900);

const setups: Record<string, Setup> = {
  "far away": { radius: 4.08, at: [300, 0, 0] },
  "the start": { radius: 4.08, at: [16, 0, 0] },
  "close by": { radius: 4.08, at: [5, 0, 0] },
  "the ground": { radius: 4.08, at: [4.09, 0, 0] },
  "a light star": { radius: 8, at: [12, 0, 0] },
  "a star inside its light ring": { radius: 2.5, at: [10, 0, 0] },
  "below the light ring": { radius: 2.3, at: [2.6, 0, 0] },
};

describe.skipIf(!hasGpu)("the neutron star's shaders", () => {
  it("compile", async () => {
    expect(await shaderErrors(resolveIncludes(probe, snippets))).toEqual([]);
    expect(await shaderErrors(viewShader)).toEqual([]);
  });

  /**
   * Errors are given as the change of aim that would explain them (backward error): close to the edge,
   * or to a circle of light, a tiny change of aim moves the end a long way.
   */
  it.each(Object.entries(setups))(
    "follow light as exactly as a pixel needs from %s",
    async (_, s) => {
      const r = s.at[0];
      const got = await follow(
        s,
        AIMS.map((a) => [-Math.cos(a), Math.sin(a), 0]),
      );
      let worst = 0;
      let late = 0;
      let compared = 0;
      AIMS.forEach((aim, i) => {
        const exact = followRay(s.radius, r, aim, { h: 0.01 });
        const near = followRay(s.radius, r, aim + 1e-6, { h: 0.01 });
        expect(got[i].hit, `at ${aim}`).toBe(exact.hit);
        if (near.hit !== exact.hit) return;
        const spread = 1 + Math.abs(near.angle - exact.angle) / 1e-6;
        const [x, y] = [Math.cos(exact.angle), Math.sin(exact.angle)];
        worst = Math.max(worst, Math.hypot(got[i].d[0] - x, got[i].d[1] - y) / spread);
        if (exact.hit)
          late = Math.max(late, Math.abs(got[i].delay - exact.delay) / (spread * (1 + r * 1e-3)));
        compared++;
      });
      expect(compared).toBeGreaterThan(890);
      // A pixel is about 1e-3 rad. The delay counts with the star's turn, 0.05 per unit at most.
      expect(worst).toBeLessThan(2e-4);
      expect(late).toBeLessThan(2e-3);
    },
  );

  it("give the colours that clocks and moving ground ask for", async () => {
    const still = { radius: 4.08, at: [16, 0, 0] as Vec3 };
    const [middle] = await follow(still, [[-1, 0, 0]]);
    expect(middle.shift).toBeCloseTo(clockRate(4.08) / clockRate(16), 5);
    // On the equator, close above the ground: the ground straight below moves sideways at β.
    const omega = 0.04;
    const low = { radius: 4.08, at: [4.0801, 0, 0] as Vec3, omega };
    const beta = groundSpeed(4.08, omega, 1);
    const [below, east, west] = await follow(low, [
      [-1, 0, 0],
      [-1e-3, 1, 0],
      [-1e-3, -1, 0],
    ]);
    expect(below.shift).toBeCloseTo(Math.sqrt(1 - beta * beta), 3);
    // It turns to +y: ground to the east runs away.
    expect(east.shift).toBeCloseTo(Math.sqrt((1 - beta) / (1 + beta)), 2);
    expect(west.shift).toBeCloseTo(Math.sqrt((1 + beta) / (1 - beta)), 2);
  });

  it("show half of the star without bending", async () => {
    const [near, past] = await follow({ radius: 4, at: [10, 0, 0], bending: false }, [
      [-1, 0.4, 0],
      [-1, 0.45, 0],
    ]);
    expect(near.hit).toBe(true);
    expect(Math.acos(near.d[0])).toBeLessThan(Math.PI / 2);
    expect(past.hit).toBe(false);
  });
});
