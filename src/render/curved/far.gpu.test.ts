import { describe, expect, it } from "vitest";
import { shiftSampler, shiftTexture } from "../../relativity/shift-texture";
import { blackbodyTable } from "../../bh/blackbody";
import { resolveIncludes } from "../../shell/wgsl/include";
import { compute, createBuffer, hasGpu, testDevice } from "../../testing/gpu";
import { curvedSnippets } from "./shaders";

const PLACES = 6;

/** Runs WGSL that fills out[id.x] in the curved scene, with a lamp of kind `kind` at `lamp`. */
async function run(
  body: string,
  { k, lamp, kind }: { k: number; lamp: number[]; kind: number },
): Promise<Float32Array> {
  const code = resolveIncludes(
    `#include "curved/scene"
@group(0) @binding(3) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(1)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let keep = 0.0 * (pass_info.offset + shift_row(0.5, 0.0).x + bb(1000.0).x);
${body}
}`,
    curvedSnippets,
  );
  const frame = new Float32Array(56);
  frame.set([1, 1, 1, 0], 16);
  frame.set(lamp, 24);
  frame.set([1, 1, 1, kind], 28);
  frame.set([1, 0, 0.002, 0], 32);
  frame.set([k, 1 / 20], 36);
  frame.set([0, 0, 0, 1], 40);
  const device = await testDevice();
  const out = await createBuffer(16 * PLACES, "storage");
  const bindings = {
    0: await createBuffer(frame, "uniform"),
    1: await createBuffer(Float32Array.of(1, 0, 0, 0), "uniform"),
    2: await createBuffer(blackbodyTable() as Float32Array<ArrayBuffer>, "storage"),
    3: out,
    4: shiftTexture(device, false).createView(),
    5: shiftSampler(device),
  };
  return compute([{ code, entryPoint: "main", bindings, workgroups: PLACES }], out);
}

describe.skipIf(!hasGpu)("far out in hyperbolic space", () => {
  it("distances, light and normals stay right", async () => {
    // At distance χ along (0.6, 0, −0.8), with a normal at 60° to the way there and a lamp at
    // infinity in the direction of that way: the headlight shines on it with cos 60°.
    const got = await run(
      `  let chi = 2.0 + 2.0 * f32(id.x);
  let u = vec3f(0.6, 0.0, -0.8);
  let p = vec4f(sinh(chi) * u, cosh(chi));
  let n = 0.5 * vec4f(cosh(chi) * u, sinh(chi)) + vec4f(0.0, 0.8660254, 0.0, 0.0);
  let q = to_model(select(1.0, 1.7, chi < 5.0) * p, -1.0);
  let m = unit_normal(q, n);
  out[id.x] = vec4f(distance_from_camera(p, -1.0), fill_light(q, m), dot(m, n) / dot(n, n),
    q.w / p.w + keep);`,
      { k: -1, lamp: [0.6, 0, -0.8, 1], kind: 2 },
    );
    for (let i = 0; i < PLACES; i++) {
      expect(got[4 * i]).toBeCloseTo(2 + 2 * i, 4);
      expect(got[4 * i + 1]).toBeCloseTo(0.5, 2);
      expect(got[4 * i + 2]).toBeCloseTo(1, 2);
      expect(got[4 * i + 3]).toBeCloseTo(1, 1);
    }
  });
});

describe.skipIf(!hasGpu)("a lamp", () => {
  const sides = `  let p = vec4f(0.0, 0.0, 0.0, 1.0);
  let up = vec4f(0.0, select(-1.0, 1.0, id.x % 2u == 0u), 0.0, 0.0);
  out[id.x] = vec4f(lamp_light(p, up, id.x >= 2u), keep);`;
  const above = { flat: [0, 1, 0, 1], sphere: [0, Math.sin(1), 0, Math.cos(1)] };

  it("lights the side that faces it, and both sides of a leaf", async () => {
    for (const [k, lamp] of [
      [0, above.flat],
      [1, above.sphere],
      [-1, [0, Math.sinh(1), 0, Math.cosh(1)]],
    ] as const) {
      const got = await run(sides, { k, lamp: [...lamp], kind: 1 });
      const full = k === 0 ? 1 : k > 0 ? 1 / Math.sin(1) ** 2 : 1 / Math.sinh(1) ** 2;
      expect(got[0]).toBeCloseTo(full, 3);
      expect(got[4]).toBe(0);
      expect(got[8]).toBeCloseTo(full, 3);
      expect(got[12]).toBeCloseTo(full, 3);
    }
  });

  it("at infinity in H³ shines from its ideal point, and with −ξ towards it, just as bright", async () => {
    const from = await run(sides, { k: -1, lamp: [0, 1, 0, 1], kind: 2 });
    const towards = await run(sides, { k: -1, lamp: [0, -1, 0, -1], kind: 2 });
    expect([from[0], from[4]]).toEqual([1, 0]);
    expect([towards[0], towards[4]]).toEqual([0, 1]);
  });

  it("lights both sides of everything in S³ if its light can go all the way round", async () => {
    const got = await run(sides, { k: 1, lamp: above.sphere, kind: 3 });
    expect(got[4]).toBeCloseTo(got[0], 5);
  });
});
