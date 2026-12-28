import { blackbodyTable } from "../bh/blackbody";
import type { CaseContext, RenderTarget } from "../shell/case";

/** What a pass has on the graphics card. */
interface Stage {
  readonly queue: GPUQueue;
  readonly pipeline: GPURenderPipeline;
  readonly bindings: GPUBindGroup;
  readonly uniforms: GPUBuffer;
  readonly colours: GPUBuffer;
}

/**
 * A picture from one ray per pixel, traced in the fragment shader `fs` of a triangle `vs` that covers the
 * screen. The shader finds its uniforms at binding 0 and the colours of black bodies
 * (render/light.wgsl) at binding 1.
 */
export class RayPass {
  private stage?: Stage;
  private readonly data: Float32Array<ArrayBuffer>;

  /** `floats`: the length of the uniforms. */
  constructor(
    private readonly label: string,
    private readonly shader: string,
    floats: number,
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
    const table = blackbodyTable();
    const uniforms = buffer(this.data.byteLength, GPUBufferUsage.UNIFORM);
    const colours = buffer(table.byteLength, GPUBufferUsage.STORAGE);
    device.queue.writeBuffer(colours, 0, table);
    const bindings = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [uniforms, colours].map((b, binding) => ({ binding, resource: { buffer: b } })),
    });
    this.stage = { queue: device.queue, pipeline, bindings, uniforms, colours };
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
    this.stage?.colours.destroy();
  }
}
