import { describe, expect, it } from "vitest";
import { resolveIncludes } from "../shell/wgsl/include";
import { compute, createBuffer, hasGpu, shaderErrors } from "../testing/gpu";
import { type Pair, type Vec3, pairOf, rayFrom, trace } from "./geometry";
import { PARAMS_LENGTH, packParams } from "./params";
import { snippets, viewShader } from "./shaders";
import probe from "./testing/probe.wgsl?raw";

/** Where the shipped shader finds that rays from `at` in these directions end. */
async function follow(pair: Pair, at: Vec3, ways: readonly Vec3[]) {
  const data = new Float32Array(PARAMS_LENGTH);
  const frame = [
    [0, 0, 0, 1],
    [1, 0, 0, 0],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
  ];
  packParams(data, {
    ...{ pair, at, frame, fx: 1, fy: 1, pixel: 1e-3, stepScale: 0.1 },
    ...{
      doppler: true,
      beaming: false,
      exposure: 1,
      grid: false,
      paint: false,
      width: 1,
      height: 1,
    },
  });
  const params = await createBuffer(data, "uniform");
  const input = await createBuffer(new Float32Array(ways.flatMap((w) => [...w, 0])), "storage");
  const output = await createBuffer(ways.length * 16, "storage");
  const pass = {
    code: resolveIncludes(probe, snippets),
    entryPoint: "probe",
    bindings: { 0: params, 1: input, 2: output },
    workgroups: Math.ceil(ways.length / 64),
  };
  const raw = await compute([pass], output);
  for (const b of [params, input, output]) b.destroy();
  return ways.map((_, i) => {
    const [x, y, z, what] = raw.subarray(4 * i, 4 * i + 4);
    return { sky: [x, y, z] as Vec3, fate: (["sky", 0, 1, "lost"] as const)[what] };
  });
}

const between = (a: Vec3, b: Vec3) => Math.hypot(...a.map((x, i) => x - b[i]));

/** Directions on a square grid round the one towards the middle of the pair. */
function towards(at: Vec3, half: number): Vec3[] {
  const long = Math.hypot(...at);
  const f = at.map((x) => -x / long);
  const right = [f[1], -f[0], 0].map((x) => x / Math.hypot(f[0], f[1]));
  const up = [
    right[1] * f[2] - right[2] * f[1],
    right[2] * f[0] - right[0] * f[2],
    right[0] * f[1] - right[1] * f[0],
  ];
  return Array.from({ length: 900 }, (_, n) => {
    const [a, b] = [n % 30, Math.floor(n / 30)].map((i) => (half * (i - 14.5)) / 14.5);
    return f.map((x, i) => x + a * right[i] + b * up[i]) as Vec3;
  });
}

const setups: Record<string, [Pair, Vec3, number]> = {
  "the side": [pairOf(1, 1, 2), [0, -15, 0.5], 0.8],
  "far away": [pairOf(1, 1, 2), [10, -80, 5], 0.15],
  "in front of one of them": [pairOf(1, 1, 3), [-14, -0.5, 1], 0.8],
  "between them": [pairOf(1, 1, 2), [0, 0.02, 0.1], 1.5],
  "close to one of them": [pairOf(1, 1, 2), [-0.8, -0.1, 0], 1.5],
  "two that are close together": [pairOf(1, 1, 0.3), [0, -12, 1], 1],
  "where light can be caught for good": [pairOf(1, 1, 1), [0, -12, 1], 0.9],
  "a small one beside a large one": [pairOf(1, 0.2, 4), [2, -14, 1], 0.6],
  "a single one": [pairOf(1, 1, 0), [0, -15, 1], 0.8],
};

describe.skipIf(!hasGpu)("the shaders of the two holes", () => {
  it("compile", async () => {
    expect(await shaderErrors(resolveIncludes(probe, snippets))).toEqual([]);
    expect(await shaderErrors(viewShader)).toEqual([]);
  });

  /**
   * Errors are given as the change of aim that would explain them (backward error): in the chaotic parts a
   * tiny change of aim sends a ray anywhere.
   */
  it.each(Object.entries(setups))(
    "follow light as exactly as a pixel needs, for %s",
    async (_, [pair, at, half]) => {
      const ways = towards(at, half);
      const got = await follow(pair, at, ways);
      const exactly = (way: Vec3) =>
        trace(pair, rayFrom(pair, at, way), { scale: 0.02, maxSteps: 20000 });
      const AIM = 2e-4;
      const errors: number[] = [];
      let elsewhere = 0;
      ways.forEach((way, i) => {
        const exact = exactly(way);
        const near = [0, 1, 2].map((c) =>
          exactly(way.map((x, j) => x + (j === c ? 1e-6 : 0)) as Vec3),
        );
        if (got[i].fate !== exact.fate) {
          // Only right at an edge: a slightly different aim must end there too.
          const beside = [-1, 1].flatMap((s) =>
            [0, 1, 2].map((c) => exactly(way.map((x, j) => x + (j === c ? s * AIM : 0)) as Vec3)),
          );
          if (!beside.some((t) => t.fate === got[i].fate)) elsewhere++;
          return;
        }
        if (exact.fate !== "sky") return;
        const turn = Math.max(...near.map((t) => between(t.sky, exact.sky) / 1e-6));
        errors.push(between(got[i].sky, exact.sky) / (1 + turn));
      });
      expect(elsewhere).toBe(0);
      expect(errors.length).toBeGreaterThan(200);
      // A pixel is about 1e-3 rad.
      expect(Math.max(...errors)).toBeLessThan(AIM);
    },
  );
});
