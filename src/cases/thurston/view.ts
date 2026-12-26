import { blackbodyTable } from "../../bh/blackbody";
import type { CaseContext, RenderTarget } from "../../shell/case";
import type { View } from "../../shell/split-world";
import { marchShader } from "../../thurston/shaders";
import { UNIFORMS, writeUniforms } from "./scene";
import type { ThurstonSim } from "./sim";

/** What the view has on the graphics card. */
interface Stage {
  readonly queue: GPUQueue;
  readonly pipeline: GPURenderPipeline;
  readonly bindings: GPUBindGroup;
  readonly uniforms: GPUBuffer;
  readonly colours: GPUBuffer;
}

/** Draws what the ship sees: one ray per pixel, marched along its geodesic in the shader. */
export class ThurstonView implements View<ThurstonSim> {
  private stage?: Stage;
  private readonly data = new Float32Array(UNIFORMS);

  async init({ gpu }: CaseContext): Promise<void> {
    const { device } = gpu;
    const module = device.createShaderModule({ label: "thurston", code: marchShader });
    const pipeline = await device.createRenderPipelineAsync({
      label: "thurston",
      layout: "auto",
      vertex: { module, entryPoint: "vs" },
      fragment: { module, entryPoint: "fs", targets: [{ format: gpu.format }] },
      primitive: { topology: "triangle-list" },
    });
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

  render(sim: ThurstonSim, encoder: GPUCommandEncoder, target: RenderTarget): void {
    if (!this.stage) return;
    const { queue, pipeline, bindings, uniforms } = this.stage;
    writeUniforms(this.data, sim, target.width, target.height);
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
