import {
  type Bounds,
  TEXTURED_VERTEX_BYTES,
  type TexturedMeshData,
  boundsOf,
} from "./textured-mesh";
import type { Mat4 } from "../../math/mat4";
import type { Gpu } from "../../shell/case";
import type { Materials } from "./materials";
import type { CurvedRenderer, PassDrawer } from "./renderer";
import { texturedShader } from "./shaders";
import { type Viewpoint, apparentDistance } from "./skinned";

/** Model matrix (16), tint and brightness (4), scale, share of leaves, depth and wheels (4), velocity (4). */
const FLOATS_PER_THING = 28;

const AT_REST = [0, 0, 0] as const;

/** One tree or house: where it stands and what sets it apart from others of its kind. */
export interface Thing {
  readonly frame: Mat4;
  readonly tint: readonly [number, number, number];
  readonly scale: number;
  /**
   * For things that lie on others: the share by which their depth is less than their distance, so
   * that they win where triangles only approximate a curved picture.
   */
  readonly nearer?: number;
  /** Dims far copies in closed spaces; 1 by default. */
  readonly brightness?: number;
  /**
   * Velocity in units of c, in camera axes, for things that move (flat space only). `frame` is then
   * where it was when the light left its origin, and `rolled` the angle (rad) of its wheels then.
   * Its frame and its mesh are those of the thing at rest: the shader shortens it.
   */
  readonly velocity?: readonly [number, number, number];
  readonly rolled?: number;
}

/** When to draw less of a kind of thing, and when none of it. */
export interface Detail {
  /** Apparent distances (m) from which on the next level of detail is used. */
  readonly limits: readonly number[];
  /** Nothing of it is further than this from its foot (m). */
  readonly size: number;
  /** Share of the prunable cards to draw at an apparent distance (m); all by default. */
  keep?(metres: number): number;
  /** Its pictures have no holes, which makes it much cheaper to draw. */
  readonly opaque?: boolean;
}

/** One kind of thing on the GPU, with its instances of this frame. */
export interface TexturedMesh {
  /** The room it takes up at scale 1, in full detail. */
  readonly bounds: Bounds;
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
  readonly opaque: boolean;
}

/**
 * Draws many copies of textured things that do not move by themselves, in S³, E³ or H³. All share
 * one texture array, so a kind of thing is one instanced draw per level of detail, however many
 * materials it has.
 */
export class TexturedPipeline implements PassDrawer {
  private readonly solid: GPURenderPipeline;
  private readonly cutOut: GPURenderPipeline;
  private readonly thingLayout: GPUBindGroupLayout;
  private readonly meshes: (GpuTexturedMesh & { destroy(): void })[] = [];

  constructor(
    private readonly gpu: Gpu,
    renderer: CurvedRenderer,
    private readonly materials: Materials,
  ) {
    const device = gpu.device;
    const module = device.createShaderModule({ label: "textured", code: texturedShader });
    this.thingLayout = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: "read-only-storage" } },
      ],
    });
    const layout = device.createPipelineLayout({
      bindGroupLayouts: [renderer.frameLayout, materials.layout, this.thingLayout],
    });
    const pipeline = (label: string, entryPoint: string, holes: boolean): GPURenderPipeline =>
      device.createRenderPipeline({
        label,
        layout,
        vertex: {
          module,
          entryPoint: "vs",
          constants: renderer.constants,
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
        fragment: {
          module,
          entryPoint,
          constants: renderer.constants,
          targets: [{ format: gpu.format }],
        },
        primitive: { topology: "triangle-list", cullMode: "none" },
        depthStencil: { format: gpu.depthFormat, depthWriteEnabled: true, depthCompare: "less" },
        multisample: {
          count: gpu.sampleCount,
          alphaToCoverageEnabled: holes && gpu.sampleCount > 1,
        },
      });
    this.solid = pipeline("textured, solid", "fs_opaque", false);
    this.cutOut = pipeline("textured", "fs", true);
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
      opaque: detail.opaque ?? false,
      bounds: boundsOf(meshes[0]),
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
            data[at + 22] = t.nearer ?? 0;
            data[at + 23] = t.rolled ?? 0;
            data.set(t.velocity ?? AT_REST, at + 24);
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
    pass.setBindGroup(1, this.materials.bindGroup);
    // The solid things first: what they hide of the others is then never shaded.
    for (const opaque of [true, false]) {
      const meshes = this.meshes.filter((m) => m.opaque === opaque && m.counts.some((n) => n > 0));
      if (meshes.length === 0) continue;
      pass.setPipeline(opaque ? this.solid : this.cutOut);
      for (const m of meshes) {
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
  }

  dispose(): void {
    for (const m of this.meshes) m.destroy();
    this.meshes.length = 0;
  }
}
