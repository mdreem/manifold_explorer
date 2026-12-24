import { TEXTURED_VERTEX_BYTES, type TexturedMeshData } from "./textured-mesh";
import type { Mat4 } from "../../math/mat4";
import type { Gpu } from "../../shell/case";
import type { CurvedRenderer, PassDrawer } from "./renderer";
import { texturedShader } from "./shaders";
import { type Viewpoint, apparentDistance } from "./skinned";

/** Model matrix (16), tint and brightness (4), scale and share of leaves (4, two unused). */
const FLOATS_PER_THING = 24;

/** One tree or house: where it stands and what sets it apart from others of its kind. */
export interface Thing {
  readonly frame: Mat4;
  readonly tint: readonly [number, number, number];
  readonly scale: number;
  /** Dims far copies in closed spaces; 1 by default. */
  readonly brightness?: number;
}

/** When to draw less of a kind of thing, and when none of it. */
export interface Detail {
  /** Apparent distances (m) from which on the next level of detail is used. */
  readonly limits: readonly number[];
  /** Nothing of it is further than this from its foot (m). */
  readonly size: number;
  /** Share of the prunable cards to draw at an apparent distance (m); all by default. */
  keep?(metres: number): number;
}

/** One kind of thing on the GPU, with its instances of this frame. */
export interface TexturedMesh {
  setThings(things: readonly Thing[], from: Viewpoint): void;
}

interface GpuLevel {
  readonly vertices: GPUBuffer;
  readonly indices: GPUBuffer;
  readonly indexCount: number;
}

interface GpuTexturedMesh extends TexturedMesh {
  readonly levels: readonly GpuLevel[];
  /** Things per level of detail; they are stored in that order. */
  readonly counts: number[];
  readonly bindGroup: GPUBindGroup;
}

/**
 * Draws many copies of textured things that do not move by themselves, in S³, E³ or H³. All share
 * one texture array, so a kind of thing is one instanced draw per level of detail, however many
 * materials it has.
 */
export class TexturedPipeline implements PassDrawer {
  private readonly pipeline: GPURenderPipeline;
  private readonly thingLayout: GPUBindGroupLayout;
  private readonly materials: GPUBindGroup;
  private readonly texture: GPUTexture;
  private readonly meshes: (GpuTexturedMesh & { destroy(): void })[] = [];

  /** `mips` holds, for every layer, its picture at full size and halved again and again. */
  constructor(
    private readonly gpu: Gpu,
    renderer: CurvedRenderer,
    mips: readonly (readonly ImageBitmap[])[],
  ) {
    const device = gpu.device;
    const module = device.createShaderModule({ label: "textured", code: texturedShader });
    const materialLayout = device.createBindGroupLayout({
      entries: [
        {
          binding: 0,
          visibility: GPUShaderStage.FRAGMENT,
          texture: { viewDimension: "2d-array" },
        },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
      ],
    });
    this.thingLayout = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: "read-only-storage" } },
      ],
    });
    this.pipeline = device.createRenderPipeline({
      label: "textured",
      layout: device.createPipelineLayout({
        bindGroupLayouts: [renderer.frameLayout, materialLayout, this.thingLayout],
      }),
      vertex: {
        module,
        entryPoint: "vs",
        buffers: [
          {
            arrayStride: TEXTURED_VERTEX_BYTES,
            attributes: [
              { shaderLocation: 0, offset: 0, format: "float32x3" },
              { shaderLocation: 1, offset: 12, format: "snorm8x4" },
              { shaderLocation: 2, offset: 16, format: "float32x2" },
              { shaderLocation: 3, offset: 24, format: "uint8x4" },
              { shaderLocation: 4, offset: 28, format: "float32x3" },
            ],
          },
        ],
      },
      fragment: { module, entryPoint: "fs", targets: [{ format: gpu.format }] },
      primitive: { topology: "triangle-list", cullMode: "none" },
      depthStencil: { format: gpu.depthFormat, depthWriteEnabled: true, depthCompare: "less" },
      multisample: { count: gpu.sampleCount, alphaToCoverageEnabled: gpu.sampleCount > 1 },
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
    this.materials = device.createBindGroup({
      layout: materialLayout,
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

  private buffer(data: Uint8Array<ArrayBuffer> | Uint32Array<ArrayBuffer>, usage: number) {
    const b = this.gpu.device.createBuffer({
      size: data.byteLength,
      usage: usage | GPUBufferUsage.COPY_DST,
    });
    this.gpu.device.queue.writeBuffer(b, 0, data);
    return b;
  }

  /** Uploads a kind of thing, with one mesh per level of detail. */
  createMesh(meshes: readonly TexturedMeshData[], detail: Detail): TexturedMesh {
    const device = this.gpu.device;
    const levels = meshes.map((m) => ({
      vertices: this.buffer(m.vertices, GPUBufferUsage.VERTEX),
      indices: this.buffer(m.indices, GPUBufferUsage.INDEX),
      indexCount: m.indices.length,
    }));
    let data = new Float32Array(0);
    let storage: GPUBuffer | undefined;
    let bindGroup: GPUBindGroup;
    const counts = levels.map(() => 0);
    const reserve = (count: number): void => {
      storage?.destroy();
      data = new Float32Array(count * FLOATS_PER_THING);
      storage = device.createBuffer({
        size: data.byteLength,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      });
      const entries = [{ binding: 0, resource: { buffer: storage } }];
      bindGroup = device.createBindGroup({ layout: this.thingLayout, entries });
    };
    reserve(16);
    const mesh = {
      levels,
      counts,
      get bindGroup() {
        return bindGroup;
      },
      setThings: (things: readonly Thing[], from: Viewpoint): void => {
        const byLevel: { thing: Thing; keep: number }[][] = levels.map(() => []);
        for (const t of things) {
          const metres = apparentDistance(t.frame, from, detail.size * t.scale);
          if (metres === undefined) continue;
          const level = detail.limits.filter((limit) => metres > limit).length;
          byLevel[level].push({ thing: t, keep: detail.keep?.(metres) ?? 1 });
        }
        byLevel.forEach((ts, level) => (counts[level] = ts.length));
        const count = counts.reduce((a, b) => a + b, 0);
        if (count * FLOATS_PER_THING > data.length) reserve(2 * count);
        let at = 0;
        for (const ts of byLevel)
          for (const { thing: t, keep } of ts) {
            data.set(t.frame, at);
            data.set(t.tint, at + 16);
            data[at + 19] = t.brightness ?? 1;
            data[at + 20] = t.scale;
            data[at + 21] = keep;
            at += FLOATS_PER_THING;
          }
        if (at > 0) device.queue.writeBuffer(storage!, 0, data, 0, at);
      },
      destroy: (): void => {
        storage?.destroy();
        for (const l of levels) {
          l.vertices.destroy();
          l.indices.destroy();
        }
      },
    };
    this.meshes.push(mesh);
    return mesh;
  }

  draw(pass: GPURenderPassEncoder): void {
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(1, this.materials);
    for (const m of this.meshes) {
      if (m.counts.every((n) => n === 0)) continue;
      pass.setBindGroup(2, m.bindGroup);
      let first = 0;
      m.levels.forEach((l, i) => {
        if (m.counts[i] > 0) {
          pass.setVertexBuffer(0, l.vertices);
          pass.setIndexBuffer(l.indices, "uint32");
          pass.drawIndexed(l.indexCount, m.counts[i], 0, 0, first);
        }
        first += m.counts[i];
      });
    }
  }

  dispose(): void {
    for (const m of this.meshes) m.destroy();
    this.meshes.length = 0;
    this.texture.destroy();
  }
}
