import { describe, expect, it } from "vitest";
import { resolveIncludes } from "../shell/wgsl/include";
import { compute, createBuffer, hasGpu, testDevice } from "../testing/gpu";
import { relativitySnippets } from "./snippets";
import { shiftSampler, shiftTexture } from "./shift-texture";
import { shiftOf } from "./spectrum";
import { type V3, lookBack } from "./worldline";

const vec = (v: readonly number[]): string => `vec3f(${v.map((x) => x.toFixed(4)).join()})`;

/** Runs WGSL that fills `out` once. */
async function run(size: number, body: string): Promise<Float32Array> {
  const out = await createBuffer(16 * size, "storage");
  const code = resolveIncludes(
    `@group(0) @binding(0) var<storage, read_write> out: array<vec4f>;
@group(0) @binding(1) var shifts: texture_2d<f32>;
@group(0) @binding(2) var shifts_sampler: sampler;
#include "relativity/spectral"
#include "relativity/motion"
@compute @workgroup_size(1)
fn main() {
  out[0].w = shift_row(0.5, 0.0).x * 0.0;
${body}
}`,
    relativitySnippets,
  );
  const device = await testDevice();
  const bindings = { 0: out, 1: shiftTexture(device).createView(), 2: shiftSampler(device) };
  return compute([{ code, entryPoint: "main", bindings, workgroups: 1 }], out);
}

describe.skipIf(!hasGpu)("special relativity in the shaders", () => {
  it("puts every point of a moving thing where lookBack() says it was", async () => {
    const v: V3 = [0.6, 0, -0.5];
    const origin: V3 = [4, -1, -9];
    const corners: V3[] = [
      [0, 0, 0],
      [2, 1, 0.5],
      [-1.5, 0.4, -2],
    ];
    const seenAt = (now: V3): V3 => {
      const s = lookBack(now, v);
      return [now[0] - v[0] * s, now[1] - v[1] * s, now[2] - v[2] * s];
    };
    const o = seenAt(origin);
    const got = await run(
      corners.length,
      corners
        .map((c, i) => {
          const p = o.map((x, a) => x + c[a]);
          return `out[${i}] = vec4f(retarded(${vec(p)}, ${vec(o)}, ${vec(v)}), 0.0);`;
        })
        .join("\n"),
    );
    corners.forEach((c, i) =>
      seenAt([origin[0] + c[0], origin[1] + c[1], origin[2] + c[2]]).forEach((x, a) =>
        expect(got[4 * i + a]).toBeCloseTo(x, 2),
      ),
    );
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
});
