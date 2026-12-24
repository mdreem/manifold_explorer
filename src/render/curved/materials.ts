import type { Gpu } from "../../shell/case";

/**
 * The pictures of a world's surfaces: one texture array and its sampler, shared by all pipelines
 * that draw textured things.
 */
export class Materials {
  readonly layout: GPUBindGroupLayout;
  readonly bindGroup: GPUBindGroup;
  private readonly texture: GPUTexture;

  /** `mips` holds, for every layer, its picture at full size and halved again and again. */
  constructor({ device }: Gpu, mips: readonly (readonly ImageBitmap[])[]) {
    this.layout = device.createBindGroupLayout({
      entries: [
        {
          binding: 0,
          visibility: GPUShaderStage.FRAGMENT,
          texture: { viewDimension: "2d-array" },
        },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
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
      ],
    });
  }

  dispose(): void {
    this.texture.destroy();
  }
}
