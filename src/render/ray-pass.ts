import { blackbodyTable } from "../bh/blackbody";
import type { CaseContext, RenderTarget } from "../shell/case";

/** What a pass has on the graphics card. */
interface Stage {
  readonly queue: GPUQueue;
  readonly pipeline: GPURenderPipeline;
  readonly bindings: GPUBindGroup;
  readonly uniforms: GPUBuffer;
  readonly tables: readonly GPUBuffer[];
}

/**
 * A picture from one ray per pixel, traced in the fragment shader `fs` of a triangle `vs` that covers the
 * screen. The shader finds its uniforms at binding 0 and the colours of black bodies
 * (render/light.wgsl) at binding 1. Tables of the world's own come after that.
 */
export class RayPass {
  private stage?: Stage;
  private readonly data: Float32Array<ArrayBuffer>;

  /** `floats`: the length of the uniforms. `own`: makes the world's own tables. */
  constructor(
    private readonly label: string,
    private readonly shader: string,
    floats: number,
    private readonly own: () => readonly Float32Array<ArrayBuffer>[] = () => [],
  ) {
    this.data = new Float32Array(floats);
  }

  async init({ gpu }: CaseContext): Promise<void> {
    const { label } = this;
    const { device } = gpu;
    const module = device.createShaderModule({ label, code: this.shader });
    const pipeline = await device.createRenderPipelineAsync({
      label,
      layout: "auto",
      vertex: { module, entryPoint: "vs" },
      fragment: { module, entryPoint: "fs", targets: [{ format: gpu.format }] },
      primitive: { topology: "triangle-list" },
    });
    // Only now: a pipeline that fails leaves nothing behind.
    const buffer = (size: number, usage: number) =>
      device.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST });
    const contents = [blackbodyTable(), ...this.own()];
    const uniforms = buffer(this.data.byteLength, GPUBufferUsage.UNIFORM);
    const tables = contents.map((table) => {
      const b = buffer(table.byteLength, GPUBufferUsage.STORAGE);
      device.queue.writeBuffer(b, 0, table);
      return b;
    });
    const bindings = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [uniforms, ...tables].map((b, binding) => ({ binding, resource: { buffer: b } })),
    });
    this.stage = { queue: device.queue, pipeline, bindings, uniforms, tables };
  }

  /** Draws the picture. `write` fills in the uniforms. */
  render(
    encoder: GPUCommandEncoder,
    target: RenderTarget,
    write: (uniforms: Float32Array) => void,
  ): void {
    if (!this.stage) return;
    const { queue, pipeline, bindings, uniforms } = this.stage;
    write(this.data);
    queue.writeBuffer(uniforms, 0, this.data);
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          // One ray per pixel: draw single-sampled, straight into the target.
          view: target.resolveView,
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
          loadOp: "clear",
          storeOp: "store",
        },
      ],
      timestampWrites: target.timestampWrites,
    });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindings);
    pass.draw(3);
    pass.end();
  }

  dispose(): void {
    this.stage?.uniforms.destroy();
    for (const b of this.stage?.tables ?? []) b.destroy();
  }
}
