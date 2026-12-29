import { describe, expect, it } from "vitest";
import { RayPass } from "../render/ray-pass";
import type { CaseContext, RenderTarget } from "../shell/case";
import { hasGpu, testDevice } from "../testing/gpu";
import { type Vec3, pairOf } from "./geometry";
import { PARAMS_LENGTH, packParams } from "./params";
import { viewShader } from "./shaders";

const [WIDTH, HEIGHT] = [160, 128];
const at: Vec3 = [0, -15, 0];
/** Two holes seen from the side, looking along +y: right is +x, up is +z. */
const frame = [
  [0, 0, 0, 1],
  [1, 0, 0, 0],
  [0, 0, 1, 0],
  [0, -1, 0, 0],
];

/** The picture in linear light, `times` as large in each direction, as rows of red, green and blue. */
async function picture(smooth: boolean, times = 1): Promise<Float64Array> {
  const device = await testDevice();
  const pass = new RayPass("test", viewShader, PARAMS_LENGTH, undefined, true);
  await pass.init({ gpu: { device, format: "rgba8unorm" } } as unknown as CaseContext);
  const [width, height] = [WIDTH * times, HEIGHT * times];
  const texture = device.createTexture({
    size: { width, height },
    format: "rgba8unorm",
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
  });
  const bytesPerRow = Math.ceil((4 * width) / 256) * 256;
  const buffer = device.createBuffer({
    size: bytesPerRow * height,
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
  });
  device.pushErrorScope("validation");
  const encoder = device.createCommandEncoder();
  const target = { resolveView: texture.createView(), width, height } as unknown as RenderTarget;
  const fy = 2.4;
  pass.render(encoder, target, (d) =>
    packParams(d, {
      ...{ pair: pairOf(1, 1, 2), at, frame, fx: (fy * height) / width, fy },
      ...{ pixel: 2 / (fy * height), stepScale: 0.1, doppler: false, beaming: false },
      // Painted shadows on a dark, even sky: all that is left to compare are the edges.
      ...{ exposure: 0, grid: true, paint: true, smooth },
    }),
  );
  encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow }, { width, height });
  device.queue.submit([encoder.finish()]);
  expect(await device.popErrorScope()).toBeNull();
  await buffer.mapAsync(GPUMapMode.READ);
  const bytes = new Uint8Array(buffer.getMappedRange());
  const mean = new Float64Array(WIDTH * HEIGHT * 3);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      for (let c = 0; c < 3; c++) {
        const pixel = Math.floor(y / times) * WIDTH + Math.floor(x / times);
        mean[3 * pixel + c] += (bytes[y * bytesPerRow + 4 * x + c] / 255) ** 2.2 / times ** 2;
      }
  buffer.destroy();
  texture.destroy();
  pass.dispose();
  return mean;
}

/** Root of the mean squared difference. */
const apart = (a: Float64Array, b: Float64Array) =>
  Math.sqrt(a.reduce((sum, x, i) => sum + (x - b[i]) ** 2, 0) / a.length);

describe.skipIf(!hasGpu)("the picture of the two holes", () => {
  it("has smoother edges with more rays, and is the same everywhere else", async () => {
    const [plain, smooth, fine] = [
      await picture(false),
      await picture(true),
      await picture(false, 8),
    ];
    expect(apart(smooth, fine)).toBeLessThan(0.35 * apart(plain, fine));
    let changed = 0;
    for (let i = 0; i < plain.length; i += 3)
      if ([0, 1, 2].some((c) => plain[i + c] !== smooth[i + c])) changed++;
    expect(changed).toBeGreaterThan(0);
    expect(changed).toBeLessThan(0.2 * WIDTH * HEIGHT);
  });
});
