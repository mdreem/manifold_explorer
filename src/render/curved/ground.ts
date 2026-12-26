import type { Gpu } from "../../shell/case";
import type { Materials } from "./materials";
import { FLOATS_PER_VERTEX } from "./mesh-data";
import type { CurvedRenderer, GpuMesh, InstanceSet, PassDrawer } from "./renderer";
import { groundShader } from "./shaders";

const FLOAT = 4;
/** Metres from the camera up to which there are tufts. */
export const TUFT_RANGE = 32;

/** A mesh on the GPU with more to say about its vertices (see src/ground/terrain.ts). */
export interface LookedMesh {
  readonly mesh: GpuMesh;
  readonly look: GPUBuffer;
}

/** What to draw this frame: every copy of the ground, and those near enough to show tufts. */
export interface Meadow {
  readonly ground: LookedMesh;
  readonly tufts?: LookedMesh;
  readonly copies: InstanceSet;
  readonly near: InstanceSet;
}

/** Numbers of the pictures in the materials. */
export interface GroundLayers {
  readonly grass: number;
  readonly earth: number;
  readonly tuft: number;
}

/** Position, normal and uv, as in every mesh of the renderer. */
const MESH: GPUVertexBufferLayout = {
  arrayStride: FLOATS_PER_VERTEX * FLOAT,
  attributes: [
    { shaderLocation: 0, offset: 0, format: "float32x4" },
    { shaderLocation: 1, offset: 16, format: "float32x4" },
    { shaderLocation: 2, offset: 32, format: "float32x2" },
  ],
};
const LOOK: GPUVertexBufferLayout = {
  arrayStride: 8 * FLOAT,
  attributes: [
    { shaderLocation: 3, offset: 0, format: "float32x3" },
    { shaderLocation: 4, offset: 12, format: "float32x3" },
    { shaderLocation: 5, offset: 24, format: "float32x2" },
  ],
};
const TUFT_LOOK: GPUVertexBufferLayout = {
  arrayStride: 6 * FLOAT,
  attributes: [
    { shaderLocation: 3, offset: 0, format: "float32x4" },
    { shaderLocation: 4, offset: 16, format: "float32x2" },
  ],
};

/** Draws grass and earth on a ground in S³, E³ or H³, inside the curved renderer's pass. */
export class GroundPipeline implements PassDrawer {
  private readonly ground: GPURenderPipeline;
  private readonly tufts: GPURenderPipeline;
  private meadow?: Meadow;

  constructor(
    gpu: Gpu,
    renderer: CurvedRenderer,
    private readonly materials: Materials,
    layers: GroundLayers,
  ) {
    const device = gpu.device;
    const module = device.createShaderModule({ label: "ground", code: groundShader });
    const layout = device.createPipelineLayout({
      bindGroupLayouts: [renderer.frameLayout, renderer.instanceLayout, materials.layout],
    });
    const pipeline = (
      name: "ground" | "tuft",
      buffers: GPUVertexBufferLayout[],
      vertex: Record<string, number>,
      fragment: Record<string, number>,
      cards: boolean,
    ): GPURenderPipeline =>
      device.createRenderPipeline({
        label: name,
        layout,
        vertex: {
          module,
          entryPoint: `vs_${name}`,
          buffers,
          constants: { ...renderer.constants, ...vertex },
        },
        fragment: {
          module,
          entryPoint: `fs_${name}`,
          targets: [{ format: gpu.format }],
          constants: { ...renderer.constants, ...fragment },
        },
        primitive: { topology: "triangle-list", cullMode: "none" },
        depthStencil: { format: gpu.depthFormat, depthWriteEnabled: true, depthCompare: "less" },
        multisample: {
          count: gpu.sampleCount,
          alphaToCoverageEnabled: cards && gpu.sampleCount > 1,
        },
      });
    const { grass, earth, tuft } = layers;
    this.ground = pipeline("ground", [MESH, LOOK], {}, { GRASS: grass, EARTH: earth }, false);
    this.tufts = pipeline("tuft", [MESH, TUFT_LOOK], { TUFT_RANGE }, { TUFT: tuft }, true);
  }

  /** Sets what is drawn from now on. */
  set(meadow: Meadow): void {
    this.meadow = meadow;
  }

  draw(pass: GPURenderPassEncoder): void {
    if (!this.meadow) return;
    const { ground, tufts, copies, near } = this.meadow;
    pass.setBindGroup(2, this.materials.bindGroup);
    for (const [pipeline, looked, instances] of [
      [this.ground, ground, copies],
      [this.tufts, tufts, near],
    ] as const) {
      if (!looked || instances.count === 0 || looked.mesh.indexCount === 0) continue;
      const { mesh, look } = looked;
      pass.setPipeline(pipeline);
      pass.setBindGroup(1, instances.bindGroup);
      pass.setVertexBuffer(0, mesh.vertexBuffer);
      pass.setVertexBuffer(1, look);
      pass.setIndexBuffer(mesh.indexBuffer, "uint32");
      pass.drawIndexed(mesh.indexCount, instances.count);
    }
  }
}

export function lookBuffer({ device }: Gpu, look: Float32Array<ArrayBuffer>): GPUBuffer {
  const b = device.createBuffer({
    size: Math.max(16, look.byteLength),
    usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(b, 0, look);
  return b;
}
