import type { Bands } from "../../relativity/spectrum";
import type { Gpu } from "../../shell/case";

/** As in textured.wgsl. */
const MAX_LAYERS = 64;

/**
 * The pictures of a world's surfaces: one texture array and its sampler, shared by all pipelines
 * that draw textured things.
 */
export class Materials {
  readonly layout: GPUBindGroupLayout;
  readonly bindGroup: GPUBindGroup;
  private readonly texture: GPUTexture;
  private readonly bands: GPUBuffer;

  /** `mips` holds, for every layer, its picture at full size and halved again and again. */
  constructor(
    { device }: Gpu,
    mips: readonly (readonly ImageBitmap[])[],
    /**
     * Brightness of each layer in the near infrared and ultraviolet, relative to the visible; a 1
     * after them marks the ground.
     */
    bands: readonly Bands[],
  ) {
    this.bands = device.createBuffer({
      size: 16 * MAX_LAYERS,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    const data = new Float32Array(4 * MAX_LAYERS);
    bands.forEach((b, i) => data.set(b, 4 * i));
    device.queue.writeBuffer(this.bands, 0, data);
    this.layout = device.createBindGroupLayout({
      entries: [
        {
          binding: 0,
          visibility: GPUShaderStage.FRAGMENT,
          texture: { viewDimension: "2d-array" },
        },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, buffer: {} },
      ],
    });
    const [{ width, height }] = mips[0];
    this.texture = device.createTexture({
      size: [width, height, mips.length],
      mipLevelCount: mips[0].length,
      format: "rgba8unorm",
      usage:
        GPUTextureUsage.TEXTURE_BINDING |
        GPUTextureUsage.COPY_DST |
        GPUTextureUsage.RENDER_ATTACHMENT,
    });
    mips.forEach((chain, z) =>
      chain.forEach((source, mipLevel) =>
        device.queue.copyExternalImageToTexture(
          { source },
          { texture: this.texture, mipLevel, origin: [0, 0, z] },
          [source.width, source.height],
        ),
      ),
    );
    this.bindGroup = device.createBindGroup({
      layout: this.layout,
      entries: [
        { binding: 0, resource: this.texture.createView({ dimension: "2d-array" }) },
        {
          binding: 1,
          resource: device.createSampler({
            addressModeU: "repeat",
            addressModeV: "repeat",
            magFilter: "linear",
            minFilter: "linear",
            mipmapFilter: "linear",
            maxAnisotropy: 4,
          }),
        },
        { binding: 2, resource: { buffer: this.bands } },
      ],
    });
  }

  dispose(): void {
    this.texture.destroy();
    this.bands.destroy();
  }
}
