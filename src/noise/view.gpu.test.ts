import { describe, expect, it } from "vitest";
import { SparseRayPass } from "../render/sparse-ray-pass";
import type { CaseContext, RenderTarget } from "../shell/case";
import { hasGpu, testDevice } from "../testing/gpu";
import type { Noise } from "./field";
import { stepLength } from "./geometry";
import { TileTexture, WallLight } from "./gpu";
import { PARAMS_LENGTH, type ViewParams, packParams } from "./params";
import { viewShader } from "./shaders";

const [WIDTH, HEIGHT] = [320, 256];
const NOISE: Noise = { strength: 0.005, size: 2.5, fine: 0, pattern: 1 };

/** The picture, as rows of red, green and blue, and the light on the wall if there is one. */
async function picture(p: Partial<ViewParams>) {
  const device = await testDevice();
  device.pushErrorScope("validation");
  const tile = new TileTexture(device);
  const wall = await WallLight.create(device, tile);
  const usage = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST;
  const planet = device.createTexture({ size: [1, 1], format: "rgba8unorm", usage });
  device.queue.writeTexture({ texture: planet }, new Uint8Array([90, 160, 40, 255]), {}, [1, 1]);
  const sampler = device.createSampler({ magFilter: "linear", minFilter: "linear" });
  const pass = new SparseRayPass("test", viewShader, PARAMS_LENGTH, {
    ...{ tracing: [10, 11], colouring: [12, 13, 14] },
    bound: () => ({
      ...{ 10: tile.view, 11: tile.sampler, 12: sampler, 13: planet.createView(), 14: wall.view },
    }),
  });
  await pass.init({ gpu: { device, format: "rgba8unorm" } } as unknown as CaseContext);
  const target = device.createTexture({
    size: [WIDTH, HEIGHT],
    format: "rgba8unorm",
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
  });
  const bytesPerRow = Math.ceil((4 * WIDTH) / 256) * 256;
  const buffer = device.createBuffer({
    size: bytesPerRow * HEIGHT,
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
  });
  const fy = 2.4;
  const write = (d: Float32Array) =>
    packParams(d, {
      ...{ noise: NOISE, at: [0, -21, 0], step: stepLength(NOISE, 0.1), behind: "sky" },
      ...{
        frame: [
          [0, 0, 0, 1],
          [1, 0, 0, 0],
          [0, 0, 1, 0],
          [0, -1, 0, 0],
        ],
      },
      ...{ fx: (fy * HEIGHT) / WIDTH, fy, pixel: 2 / (fy * HEIGHT), distance: 16, size: 3.5 },
      ...{ doppler: false, beaming: false, exposure: 1, grid: false },
      ...{ width: WIDTH, height: HEIGHT },
      ...p,
    });
  const encoder = device.createCommandEncoder();
  if (p.behind === "wall") wall.update(encoder, "once", write);
  const view = { resolveView: target.createView(), width: WIDTH, height: HEIGHT };
  pass.render(encoder, view as unknown as RenderTarget, { edges: "never" }, write);
  encoder.copyTextureToBuffer({ texture: target }, { buffer, bytesPerRow }, [WIDTH, HEIGHT]);
  device.queue.submit([encoder.finish()]);
  expect((await device.popErrorScope())?.message).toBeUndefined();
  await buffer.mapAsync(GPUMapMode.READ);
  const bytes = new Uint8Array(buffer.getMappedRange());
  const out = Float64Array.from(
    { length: WIDTH * HEIGHT * 3 },
    (_, i) =>
      bytes[Math.floor(i / 3 / WIDTH) * bytesPerRow + 4 * (Math.floor(i / 3) % WIDTH) + (i % 3)],
  );
  for (const o of [buffer, target, planet]) o.destroy();
  for (const o of [pass, wall, tile]) o.dispose();
  return out;
}

const most = (xs: Float64Array) => xs.reduce((a, b) => Math.max(a, b));
const least = (xs: Float64Array) => xs.reduce((a, b) => Math.min(a, b));
const mean = (xs: Float64Array) => xs.reduce((a, b) => a + b, 0) / xs.length;

describe.skipIf(!hasGpu)("the picture of the noisy space", () => {
  it("is the same with rays filled in as with all of them followed", async () => {
    for (const p of [{ grid: true }, { behind: "planet" }] as const) {
      const [few, all] = [await picture(p), await picture({ ...p, every: true })];
      const off = few.map((x, i) => Math.abs(x - all[i]));
      expect(mean(off)).toBeLessThan(0.3);
      expect(off.filter((x) => x > 40).length / off.length).toBeLessThan(2e-3);
    }
  });

  it("has all of the sunlight on the wall, only in other places", async () => {
    // Close in front of the wall and facing it, so that the wall fills the picture. A low exposure makes the
    // screen's scale (before its gamma) proportional to the light.
    const p: Partial<ViewParams> = { behind: "wall", at: [0, 11, 0], distance: 30, size: 14 };
    const wide = { ...p, fx: 1.7, fy: 1.7, exposure: 0.4 };
    const linear = (xs: Float64Array) =>
      xs.filter((_, i) => i % 3 === 0).map((x) => -Math.log(1 - (Math.min(x, 254) / 255) ** 2.2));
    const flat = linear(await picture({ ...wide, noise: { ...NOISE, strength: 0 } }));
    const bent = linear(await picture(wide));
    expect(most(flat) / least(flat)).toBeLessThan(1.1);
    expect(mean(bent) / mean(flat)).toBeGreaterThan(0.95);
    expect(mean(bent) / mean(flat)).toBeLessThan(1.05);
    expect(most(bent)).toBeGreaterThan(4 * mean(flat));
    expect(least(bent)).toBeLessThan(0.5 * mean(flat));
  });
});
