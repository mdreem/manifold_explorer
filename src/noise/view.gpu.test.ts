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

interface Moves {
  /** So many pictures while the ship comes closer, each of them taking far too long, and so many in the end. */
  readonly moving?: number;
  readonly still?: number;
  readonly coarsest?: number;
  /** Gets the share of the rays that each picture had. */
  readonly shares?: number[];
}

/** The picture, as rows of red, green and blue, and the light on the wall if there is one. */
async function picture(
  p: Partial<ViewParams>,
  { moving = 0, still = 1, coarsest = 2, shares }: Moves = {},
) {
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
  const write = (d: Float32Array, level = 0, before = 0) =>
    packParams(d, {
      ...{
        noise: NOISE,
        at: [0, -21 - 0.01 * before, 0],
        step: stepLength(NOISE, 0.1),
        behind: "sky",
      },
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
      ...{ width: WIDTH, height: HEIGHT, level },
      ...p,
    });
  const encoder = device.createCommandEncoder();
  if (p.behind === "wall") wall.update(encoder, "once", write);
  const view = {
    ...{ resolveView: target.createView(), width: WIDTH, height: HEIGHT },
    feedback: {
      gpuTime: (then: (ms: number) => void) => then(1000),
      drawnAt: (share: number) => void shares?.push(share),
    },
  } as unknown as RenderTarget;
  const how = { edges: "never", moving: moving ? { budget: 13, coarsest } : undefined } as const;
  // The uniforms are written before a submit, so each picture needs its own.
  for (let i = 1; i < moving + still; i++) {
    const before = device.createCommandEncoder();
    pass.render(before, view, how, (d, level) => write(d, level, Math.max(moving - i + 1, 0)));
    device.queue.submit([before.finish()]);
  }
  pass.render(encoder, view, how, (d, level) => write(d, level));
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

  it("borrows rays while it changes too slowly, and has all of them once it holds still", async () => {
    // Stronger noise, for places where every pixel needs its own ray.
    const p = { behind: "planet", noise: { ...NOISE, strength: 0.03 } } as const;
    const full = await picture(p);
    const off: number[] = [];
    for (const coarsest of [1, 2, 3]) {
      const shares: number[] = [];
      const coarse = await picture(p, { moving: 12, coarsest, shares });
      expect(shares[0]).toBe(1);
      expect(shares.at(-1)).toBe([1, 1 / 2, 1 / 4, 1 / 16][coarsest]);
      const wrong = coarse.filter((x, i) => Math.abs(x - full[i]) > 12).length;
      off.push(wrong / full.length);
      // As bright on the whole: borrowed rays do not darken the sky.
      expect(Math.abs(mean(coarse) / mean(full) - 1)).toBeLessThan(0.02);
    }
    // Most pixels are as they should be, and more so with more rays.
    expect(off[0]).toBeLessThan(off[1]);
    expect(off[1]).toBeLessThan(off[2]);
    expect(off[1]).toBeLessThan(0.1);
    expect(await picture(p, { moving: 12, still: 20 })).toEqual(full);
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
