import { describe, expect, it } from "vitest";
import { blackbodyTable } from "../../bh/blackbody";
import { aberrate, lightBoost } from "../../math/boost";
import { shiftSampler, shiftTexture } from "../../relativity/shift-texture";
import { resolveIncludes } from "../../shell/wgsl/include";
import { compute, createBuffer, hasGpu, testDevice } from "../../testing/gpu";
import { curvedSnippets } from "./shaders";

const DIRECTIONS = [
  [0, 0, -1],
  [0.6, 0, -0.8],
  [0, 1, 0],
  [-0.48, 0.64, 0.6],
] as const;

/** Where the shader puts each direction on the screen (clip x, y, w), and white light from it. */
const probe = resolveIncludes(
  `#include "curved/scene"
@group(0) @binding(3) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(1)
fn main(@builtin(global_invocation_id) id: vec3u) {
  var ds = array<vec3f, 4>(${DIRECTIONS.map((d) => `vec3f(${d.map((x) => x.toFixed(3)).join()})`).join()});
  let p = vec4f(ds[id.x], 1.0);
  let c = project_seen(p, 0.5);
  out[2u * id.x] = vec4f(c.x, c.y, c.w, pass_info.offset);
  out[2u * id.x + 1u] = vec4f(arriving(vec3f(1.0), p, 0.5), 0.0);
}`,
  curvedSnippets,
);

async function see(beta: number): Promise<Float32Array> {
  const { u, gamma } = lightBoost([0, 0, -1], beta);
  const frame = new Float32Array(52);
  frame.set([1, 1, 1, 0], 16);
  frame.set([0, 1 / 10], 36);
  frame.set([...u, gamma, 1], 40);
  const device = await testDevice();
  const out = await createBuffer(4 * 2 * 16, "storage");
  const bindings = {
    0: await createBuffer(frame, "uniform"),
    1: await createBuffer(Float32Array.of(1, 0, 0, 0), "uniform"),
    2: await createBuffer(blackbodyTable() as Float32Array<ArrayBuffer>, "storage"),
    3: out,
    4: shiftTexture(device, false).createView(),
    5: shiftSampler(device),
  };
  return compute([{ code: probe, entryPoint: "main", bindings, workgroups: 4 }], out);
}

describe.skipIf(!hasGpu)("a moving observer in the curved renderer", () => {
  it.each([0, 0.5, 0.9, -0.9])(
    "sees every direction where aberrate() says at β = %f",
    async (b) => {
      const got = await see(b);
      DIRECTIONS.forEach((d, i) => {
        const [x, y, z] = aberrate(lightBoost([0, 0, -1], b), [d[0], d[1], d[2]]);
        expect(got[8 * i]).toBeCloseTo(x, 4);
        expect(got[8 * i + 1]).toBeCloseTo(y, 4);
        expect(got[8 * i + 2]).toBeCloseTo(-z, 4);
      });
    },
  );

  it("changes no colour at rest, and turns light from ahead blue and from behind red", async () => {
    const [rest, ahead, behind] = [await see(0), await see(0.5), await see(-0.5)];
    for (let c = 4; c < 7; c++) expect(rest[c]).toBeCloseTo(1, 4);
    expect(ahead[6] / ahead[4]).toBeGreaterThan(1.3);
    expect(behind[6] / behind[4]).toBeLessThan(0.7);
    expect(ahead[5]).toBeGreaterThan(1);
    expect(behind[5]).toBeLessThan(1);
  });
});
