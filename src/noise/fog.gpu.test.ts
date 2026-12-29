import { describe, expect, it } from "vitest";
import { hasGpu, testDevice } from "../testing/gpu";
import { levels, potential } from "./field";
import { Fog } from "./fog";
import { stepLength } from "./geometry";
import { TileTexture } from "./gpu";
import { type ViewParams, packParams } from "./params";

// A row of the texture then has a whole number of 256 bytes.
const [WIDTH, HEIGHT] = [256, 256];
// Too weak to bend light, so that one can tell where a pixel looks.
const NOISE = { strength: 1e-5, size: 4, fine: 0, pattern: 3 };
const FY = 2;

/** Fog over a grey picture, seen from y = −21, as red minus blue for each pixel. Grey is 0. */
async function fogged(p: Partial<ViewParams> = {}): Promise<number[]> {
  const device = await testDevice();
  device.pushErrorScope("validation");
  const tile = new TileTexture(device);
  const fog = await Fog.create(device, tile, "rgba8unorm");
  const target = device.createTexture({
    size: [WIDTH, HEIGHT],
    format: "rgba8unorm",
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
  });
  const buffer = device.createBuffer({
    size: 4 * WIDTH * HEIGHT,
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
  });
  const view = target.createView();
  const encoder = device.createCommandEncoder();
  encoder
    .beginRenderPass({
      colorAttachments: [
        { view, clearValue: [0.5, 0.5, 0.5, 1], loadOp: "clear", storeOp: "store" },
      ],
    })
    .end();
  const noise = p.noise ?? NOISE;
  fog.render(encoder, { view, width: WIDTH, height: HEIGHT }, (d) =>
    packParams(d, {
      ...{ noise, at: [0, -21, 0], step: stepLength(noise, 0.1), behind: "sky" },
      ...{
        frame: [
          [0, 0, 0, 1],
          [1, 0, 0, 0],
          [0, 0, 1, 0],
          [0, -1, 0, 0],
        ],
      },
      ...{ fx: FY, fy: FY, pixel: 2 / (FY * HEIGHT), distance: 16, size: 3.5 },
      ...{ doppler: false, beaming: false, exposure: 1, grid: false },
      ...{ width: WIDTH, height: HEIGHT },
      ...p,
    }),
  );
  encoder.copyTextureToBuffer({ texture: target }, { buffer, bytesPerRow: 4 * WIDTH }, [
    WIDTH,
    HEIGHT,
  ]);
  device.queue.submit([encoder.finish()]);
  expect((await device.popErrorScope())?.message).toBeUndefined();
  await buffer.mapAsync(GPUMapMode.READ);
  const bytes = new Uint8Array(buffer.getMappedRange());
  const out = Array.from({ length: WIDTH * HEIGHT }, (_, i) => bytes[4 * i] - bytes[4 * i + 2]);
  for (const o of [buffer, target]) o.destroy();
  for (const o of [fog, tile]) o.dispose();
  return out;
}

describe.skipIf(!hasGpu)("the fog", () => {
  it("is blue where the way leads through a dip and orange where through a bump, and nowhere else", async () => {
    const seen = await fogged();
    const all = levels({ ...NOISE, strength: 1 });
    let [dips, bumps, clear] = [0, 0, 0];
    for (let y = 8; y < HEIGHT; y += 16)
      for (let x = 8; x < WIDTH; x += 16) {
        const way = [(2 * (x + 0.5)) / WIDTH - 1, 1 - (2 * (y + 0.5)) / HEIGHT].map((c) => c / FY);
        // The potential along the straight way.
        let [low, high] = [0, 0];
        for (let s = 10; s < 32; s += 0.25) {
          const { value } = potential(all, [s * way[0], s - 21, s * way[1]]);
          low = Math.min(low, value);
          high = Math.max(high, value);
        }
        const found = seen[y * WIDTH + x];
        if (low < -1.5 && high < 0.6) {
          dips++;
          expect(found).toBeLessThan(-10);
        } else if (high > 1.5 && low > -0.6) {
          bumps++;
          expect(found).toBeGreaterThan(10);
        } else if (high < 0.5 && low > -0.5) {
          clear++;
          expect(Math.abs(found)).toBeLessThan(4);
        }
      }
    for (const n of [dips, bumps, clear]) expect(n).toBeGreaterThan(3);
  });

  it("is not there without noise, or behind the planet", async () => {
    const most = (xs: number[]) => Math.max(...xs.map(Math.abs).filter((_, i) => i % 7 === 0));
    expect(most(await fogged({ noise: { ...NOISE, strength: 0 } }))).toBe(0);
    // A planet between the camera and the ball, large enough to hide it.
    expect(most(await fogged({ behind: "planet", distance: -15.5, size: 5 }))).toBe(0);
  });
});
