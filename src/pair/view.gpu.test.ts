import { describe, expect, it } from "vitest";
import { type Edges, SparseRayPass } from "../render/sparse-ray-pass";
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

interface Shot {
  readonly edges?: Edges;
  /** How many times as large in each direction. */
  readonly times?: number;
  /** A ray for every pixel. */
  readonly every?: boolean;
  /** Stars, or painted shadows on a black sky, where only edges are left to compare. */
  readonly sky?: "stars" | "black";
  /** Which of so many frames of the same view. */
  readonly frames?: number;
  /** So many frames before that, in which the ship comes closer and every picture takes 25 ms. */
  readonly moving?: number;
  /** Gets the share of its size at which each picture was drawn. */
  readonly shares?: number[];
}

/** The picture in linear light, scaled to WIDTH × HEIGHT, as rows of red, green and blue. */
async function picture(shot: Shot): Promise<Float64Array> {
  const { edges = "never", times = 1, every = false, sky = "black", frames = 1, moving = 0 } = shot;
  const device = await testDevice();
  const pass = new SparseRayPass("test", viewShader, PARAMS_LENGTH);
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
  const target = {
    ...{ resolveView: texture.createView(), width, height },
    feedback: {
      gpuTime: (then: (ms: number) => void) => then(25),
      drawnAt: (share: number) => void shot.shares?.push(share),
    },
  } as unknown as RenderTarget;
  const fy = 2.4;
  const stars = sky === "stars";
  for (let i = 0; i < moving + frames; i++) {
    const here: Vec3 = [0, at[1] - 0.01 * Math.max(moving - i, 0), 0];
    const encoder = device.createCommandEncoder();
    pass.render(encoder, target, { edges, adapt: moving > 0 }, (d, width, height) =>
      packParams(d, {
        ...{ pair: pairOf(1, 1, 2), at: here, frame, fx: (fy * height) / width, fy },
        ...{ pixel: 2 / (fy * height), stepScale: 0.1, doppler: false, beaming: false },
        ...{ exposure: stars ? 1 : 0, grid: !stars, paint: !stars, width, height, every },
      }),
    );
    device.queue.submit([encoder.finish()]);
  }
  const encoder = device.createCommandEncoder();
  encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow }, { width, height });
  device.queue.submit([encoder.finish()]);
  expect((await device.popErrorScope())?.message).toBeUndefined();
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
    const plain = await picture({});
    const smooth = await picture({ edges: "always" });
    const fine = await picture({ times: 8 });
    expect(apart(smooth, fine)).toBeLessThan(0.35 * apart(plain, fine));
    let changed = 0;
    for (let i = 0; i < plain.length; i += 3)
      if ([0, 1, 2].some((c) => plain[i + c] !== smooth[i + c])) changed++;
    expect(changed).toBeGreaterThan(0);
    expect(changed).toBeLessThan(0.2 * WIDTH * HEIGHT);
  });

  it("is the same with most rays filled in as with all of them followed", async () => {
    for (const sky of ["black", "stars"] as const) {
      const [few, all] = [
        await picture({ sky, times: 4 }),
        await picture({ sky, times: 4, every: true }),
      ];
      expect(Math.max(...few.map((x, i) => Math.abs(x - all[i])))).toBeLessThan(0.01);
      expect(apart(few, all)).toBeLessThan(1e-3);
    }
  });

  it("gets its smooth edges once the view holds still", async () => {
    const smooth = await picture({ edges: "always" });
    expect(await picture({ edges: "still", frames: 2 })).toEqual(await picture({}));
    expect(await picture({ edges: "still", frames: 20 })).toEqual(smooth);
    // Kept, not lost, in the pictures after.
    expect(await picture({ edges: "always", frames: 3 })).toEqual(smooth);
  });

  it("is coarser while the view changes too slowly, and in full once it holds still", async () => {
    const full = await picture({ times: 4 });
    const shares: number[] = [];
    const coarse = await picture({ times: 4, moving: 12, shares });
    expect(shares[0]).toBe(1);
    expect(shares.at(-1)).toBe(0.25);
    // The same view, only less sharp: far nearer to it than to an empty picture.
    expect(apart(coarse, full)).toBeGreaterThan(0);
    expect(apart(coarse, full)).toBeLessThan(0.3 * apart(full, new Float64Array(full.length)));
    expect(await picture({ moving: 12, frames: 20 })).toEqual(await picture({}));
    const smooth = await picture({ edges: "always" });
    expect(await picture({ moving: 12, frames: 60, edges: "still" })).toEqual(smooth);
  });
});
