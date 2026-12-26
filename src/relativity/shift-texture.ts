import {
  MOVING_IN_STEPS,
  MOVING_ROWS,
  MOVING_STEPS,
  SHIFT_ROWS,
  SHIFT_STEPS,
  movingRows,
  shiftRows,
} from "./spectrum";

/** The nearest 16-bit float, as its bits; too small for one is 0, too large the largest. */
export function halfBits(x: number): number {
  const sign = x < 0 ? 0x8000 : 0;
  const a = Math.abs(x);
  if (a >= 65504) return sign | 0x7bff;
  if (a < 2 ** -14) return sign;
  const e = Math.floor(Math.log2(a));
  // Rounding up to the next power of two carries over into the exponent, as it should.
  return sign | (((e + 15) << 10) + Math.round((a / 2 ** e - 1) * 1024));
}

function picture(
  device: GPUDevice,
  label: string,
  size: readonly [number, number],
  rows?: () => Float32Array,
): GPUTexture {
  const [width, height] = rows ? size : [1, 1];
  const texture = device.createTexture({
    label,
    size: [width, height],
    format: "rgba16float",
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  if (rows)
    device.queue.writeTexture(
      { texture },
      Uint16Array.from(rows(), halfBits),
      { bytesPerRow: 8 * width },
      [width, height],
    );
  return texture;
}

/**
 * The colours of shifted light as a picture, for shifted_light() in wgsl/spectral.wgsl. The GPU's
 * texture filter then does the interpolation between steps, which is much cheaper than reading
 * twice as many numbers from a buffer for every pixel. `lit` false gives an empty one, for worlds
 * that do not use it.
 */
export const shiftTexture = (device: GPUDevice, lit = true): GPUTexture =>
  picture(device, "shifts", [SHIFT_STEPS, SHIFT_ROWS], lit ? shiftRows : undefined);

/** The same for things that move and get their own light shifted: see moving_light(). */
export const movingTexture = (device: GPUDevice, lit = true): GPUTexture =>
  picture(
    device,
    "moving shifts",
    [MOVING_STEPS, MOVING_ROWS * MOVING_IN_STEPS],
    lit ? movingRows : undefined,
  );

export const shiftSampler = (device: GPUDevice): GPUSampler =>
  device.createSampler({ label: "shifts", magFilter: "linear", minFilter: "linear" });
