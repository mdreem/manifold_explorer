import { describe, expect, it } from "vitest";
import { resolveIncludes } from "../shell/wgsl/include";
import { compute, createBuffer, hasGpu } from "../testing/gpu";
import { lightSnippets } from "./light";
import probe from "./testing/stars-probe.wgsl?raw";

type Vec3 = [number, number, number];

const unit = (v: Vec3): Vec3 => {
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** What a pixel covers that looks along d: `long` by `short` radians, turned by `turn`. */
function look(d: Vec3, long: number, short: number, turn: number): number[] {
  const a = unit(cross(d, [0.36, 0.48, 0.8]));
  const b = cross(d, a);
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  const dx = a.map((v, i) => long * (c * v + s * b[i]));
  const dy = a.map((v, i) => short * (c * b[i] - s * v));
  return [...d, 0, ...dx, 0, ...dy, 0];
}

async function haze(looks: number[][]): Promise<number[]> {
  const blackbody = await createBuffer(new Float32Array(4 * 1024).fill(1), "storage");
  const starts = await createBuffer(new Float32Array(looks.flat()), "storage");
  const found = await createBuffer(looks.length * 16, "storage");
  const pass = {
    code: resolveIncludes(probe, lightSnippets),
    ...{ entryPoint: "haze", bindings: { 1: blackbody, 2: starts, 3: found } },
    workgroups: Math.ceil(looks.length / 64),
  };
  const raw = await compute([pass], found);
  for (const b of [blackbody, starts, found]) b.destroy();
  return looks.map((_, i) => raw[4 * i + 1]);
}

describe.skipIf(!hasGpu)("the haze of stars too close to tell apart", () => {
  it("has no step where two faces of the star map meet, however the sky is squeezed", async () => {
    const sides: number[][][] = [[], []];
    for (let axis = 0; axis < 3; axis++)
      for (const along of [-0.9, -0.5, 0, 0.3, 0.8])
        for (const long of [0.004, 0.006, 0.012, 0.024])
          for (let turn = 0; turn < Math.PI; turn += Math.PI / 12)
            sides.forEach((side, i) => {
              const d = [1, 1 + (i ? 1e-5 : -1e-5), along];
              const turned = [0, 1, 2].map((k) => d[(k + axis) % 3]) as Vec3;
              side.push(look(unit(turned), long, long / 10, turn));
            });
    const [one, other] = [await haze(sides[0]), await haze(sides[1])];
    const full = Math.max(...one);
    // Not all clear and not all haze, or the comparison would say nothing.
    expect(one.filter((h) => h > 0.1 * full && h < 0.9 * full).length).toBeGreaterThan(50);
    const step = Math.max(...one.map((h, i) => Math.abs(h - other[i])));
    expect(step / full).toBeLessThan(0.01);
  });
});
