import type { Mat4 } from "../../math/mat4";
import type { Gpu } from "../../shell/case";
import type { CurvedRenderer, PassDrawer } from "./renderer";
import { skinnedShader } from "./shaders";

/** Bytes per vertex: position f32×3, normal snorm8×4, uv unorm16×2, joints u8×4, weights unorm8×4. */
export const SKINNED_VERTEX_BYTES = 28;
/** Floats per bone and frame: three rows of an affine matrix. */
export const FLOATS_PER_BONE = 12;
/** Model matrix (16) and clip time (4). */
const FLOATS_PER_FIGURE = 20;
/** Fewer mip levels than the atlas allows, so its parts do not bleed into each other. */
const MIP_LEVELS = 6;

/** A figure with a baked, looping clip (see scripts/people/build_people.py). */
export interface SkinnedData {
  readonly vertices: Uint8Array<ArrayBuffer>;
  readonly indices: Uint16Array<ArrayBuffer>;
  readonly bones: number;
  readonly frames: number;
  /** frames × bones × FLOATS_PER_BONE. */
  readonly palette: Float32Array<ArrayBuffer>;
  readonly atlas: ImageBitmap;
}

/** Where a figure stands (its feet) and how far it is into its clip, in frames (≥ 0). */
export interface Figure {
  readonly frame: Mat4;
  readonly clipTime: number;
}

/** One kind of figure on the GPU, with its instances of this frame. */
export interface SkinnedMesh {
  setFigures(figures: readonly Figure[]): void;
}

interface GpuSkinnedMesh extends SkinnedMesh {
  readonly vertexBuffer: GPUBuffer;
  readonly indexBuffer: GPUBuffer;
  readonly indexCount: number;
  readonly figureGroup: GPUBindGroup;
  readonly count: number;
}

/** Draws crowds of skinned figures in S³, E³ or H³: one instanced draw per kind of figure. */
export class SkinnedPipeline implements PassDrawer {
  private readonly pipeline: GPURenderPipeline;
  private readonly meshLayout: GPUBindGroupLayout;
  private readonly figureLayout: GPUBindGroupLayout;
  private readonly sampler: GPUSampler;
  private readonly meshes: (GpuSkinnedMesh & { readonly meshGroup: GPUBindGroup })[] = [];
  private readonly resources: { destroy(): void }[] = [];

  constructor(
    private readonly gpu: Gpu,
    renderer: CurvedRenderer,
  ) {
    const device = gpu.device;
    const module = device.createShaderModule({ label: "skinned", code: skinnedShader });
    this.meshLayout = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: "read-only-storage" } },
        { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: {} },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: {} },
        { binding: 3, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
      ],
    });
    this.figureLayout = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: "read-only-storage" } },
      ],
    });
    this.pipeline = device.createRenderPipeline({
      label: "skinned",
      layout: device.createPipelineLayout({
        bindGroupLayouts: [renderer.frameLayout, this.meshLayout, this.figureLayout],
      }),
      vertex: {
        module,
        entryPoint: "vs",
        buffers: [
          {
            arrayStride: SKINNED_VERTEX_BYTES,
            attributes: [
              { shaderLocation: 0, offset: 0, format: "float32x3" },
              { shaderLocation: 1, offset: 12, format: "snorm8x4" },
              { shaderLocation: 2, offset: 16, format: "unorm16x2" },
              { shaderLocation: 3, offset: 20, format: "uint8x4" },
              { shaderLocation: 4, offset: 24, format: "unorm8x4" },
            ],
          },
        ],
      },
      fragment: { module, entryPoint: "fs", targets: [{ format: gpu.format }] },
      primitive: { topology: "triangle-list", cullMode: "none" },
      depthStencil: { format: gpu.depthFormat, depthWriteEnabled: true, depthCompare: "less" },
      multisample: { count: gpu.sampleCount, alphaToCoverageEnabled: gpu.sampleCount > 1 },
    });
    this.sampler = device.createSampler({
      magFilter: "linear",
      minFilter: "linear",
      mipmapFilter: "linear",
      maxAnisotropy: 4,
    });
  }

  private buffer(data: ArrayBufferView<ArrayBuffer>, usage: GPUBufferUsageFlags): GPUBuffer {
    const b = this.gpu.device.createBuffer({
      size: Math.ceil(data.byteLength / 4) * 4,
      usage: usage | GPUBufferUsage.COPY_DST,
    });
    this.gpu.device.queue.writeBuffer(b, 0, data);
    this.resources.push(b);
    return b;
  }

  /** Uploads a figure. Call `mipChain` on its atlas first (it needs awaiting). */
  createMesh(data: SkinnedData, mips: readonly ImageBitmap[]): SkinnedMesh {
    const device = this.gpu.device;
    const texture = device.createTexture({
      size: [data.atlas.width, data.atlas.height],
      mipLevelCount: mips.length,
      format: "rgba8unorm",
      usage:
        GPUTextureUsage.TEXTURE_BINDING |
        GPUTextureUsage.COPY_DST |
        GPUTextureUsage.RENDER_ATTACHMENT,
    });
    this.resources.push(texture);
    mips.forEach((source, mipLevel) =>
      device.queue.copyExternalImageToTexture({ source }, { texture, mipLevel }, [
        source.width,
        source.height,
      ]),
    );
    const palette = this.buffer(data.palette, GPUBufferUsage.STORAGE);
    const clip = this.buffer(
      new Uint32Array([data.bones, data.frames, 0, 0]),
      GPUBufferUsage.UNIFORM,
    );
    const meshGroup = device.createBindGroup({
      layout: this.meshLayout,
      entries: [
        { binding: 0, resource: { buffer: palette } },
        { binding: 1, resource: { buffer: clip } },
        { binding: 2, resource: texture.createView() },
        { binding: 3, resource: this.sampler },
      ],
    });
    const instances = new FigureBuffer(device, this.figureLayout);
    this.resources.push(instances);
    const mesh = {
      vertexBuffer: this.buffer(data.vertices, GPUBufferUsage.VERTEX),
      indexBuffer: this.buffer(data.indices, GPUBufferUsage.INDEX),
      indexCount: data.indices.length,
      meshGroup,
      get figureGroup() {
        return instances.bindGroup;
      },
      get count() {
        return instances.count;
      },
      setFigures: (figures: readonly Figure[]) => instances.write(figures),
    };
    this.meshes.push(mesh);
    return mesh;
  }

  draw(pass: GPURenderPassEncoder): void {
    pass.setPipeline(this.pipeline);
    for (const m of this.meshes) {
      if (m.count === 0) continue;
      pass.setBindGroup(1, m.meshGroup);
      pass.setBindGroup(2, m.figureGroup);
      pass.setVertexBuffer(0, m.vertexBuffer);
      pass.setIndexBuffer(m.indexBuffer, "uint16");
      pass.drawIndexed(m.indexCount, m.count);
    }
  }

  dispose(): void {
    for (const r of this.resources) r.destroy();
    this.resources.length = 0;
    this.meshes.length = 0;
  }
}

/** The atlas at full size and halved again and again (WebGPU does not make mipmaps itself). */
export async function mipChain(atlas: ImageBitmap): Promise<ImageBitmap[]> {
  const rest = Array.from({ length: MIP_LEVELS - 1 }, (_, i) =>
    createImageBitmap(atlas, {
      resizeWidth: atlas.width >> (i + 1),
      resizeHeight: atlas.height >> (i + 1),
      resizeQuality: "high",
      premultiplyAlpha: "none",
    }),
  );
  return [atlas, ...(await Promise.all(rest))];
}

/** A growable storage buffer of figures. */
class FigureBuffer {
  count = 0;
  bindGroup: GPUBindGroup;
  private buffer: GPUBuffer;
  private data = new Float32Array(16 * FLOATS_PER_FIGURE);

  constructor(
    private readonly device: GPUDevice,
    private readonly layout: GPUBindGroupLayout,
  ) {
    [this.buffer, this.bindGroup] = this.allocate();
  }

  private allocate(): [GPUBuffer, GPUBindGroup] {
    const buffer = this.device.createBuffer({
      size: this.data.byteLength,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    const entries = [{ binding: 0, resource: { buffer } }];
    return [buffer, this.device.createBindGroup({ layout: this.layout, entries })];
  }

  write(figures: readonly Figure[]): void {
    this.count = figures.length;
    if (figures.length * FLOATS_PER_FIGURE > this.data.length) {
      this.data = new Float32Array(2 * figures.length * FLOATS_PER_FIGURE);
      this.buffer.destroy();
      [this.buffer, this.bindGroup] = this.allocate();
    }
    figures.forEach((f, i) => {
      this.data.set(f.frame, i * FLOATS_PER_FIGURE);
      this.data[i * FLOATS_PER_FIGURE + 16] = f.clipTime;
    });
    if (this.count > 0)
      this.device.queue.writeBuffer(this.buffer, 0, this.data, 0, this.count * FLOATS_PER_FIGURE);
  }

  destroy(): void {
    this.buffer.destroy();
  }
}
