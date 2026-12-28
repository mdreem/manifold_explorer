import { blackbodyTable } from "../../bh/blackbody";
import type { CaseContext, DiagramContext, RenderTarget } from "../../shell/case";
import type { View } from "../../shell/split-world";
import { PARAMS_LENGTH } from "../../warp/params";
import { viewShader } from "../../warp/shaders";
import { drawWarpDiagram } from "./diagram";
import { writeUniforms } from "./scene";
import type { WarpSim } from "./sim";

/** What the view has on the graphics card. */
interface Stage {
  readonly queue: GPUQueue;
  readonly pipeline: GPURenderPipeline;
  readonly bindings: GPUBindGroup;
  readonly uniforms: GPUBuffer;
  readonly colours: GPUBuffer;
}

/** Draws what the camera sees: one ray per pixel, traced in the fragment shader. */
export class WarpView implements View<WarpSim> {
  private stage?: Stage;
  private readonly data = new Float32Array(PARAMS_LENGTH);

  async init({ gpu }: CaseContext): Promise<void> {
    const { device } = gpu;
    const module = device.createShaderModule({ label: "warp", code: viewShader });
    const pipeline = await device.createRenderPipelineAsync({
      label: "warp",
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

  render(sim: WarpSim, encoder: GPUCommandEncoder, target: RenderTarget): void {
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

  diagram(sim: WarpSim, d: DiagramContext): void {
    drawWarpDiagram(d, sim);
  }

  dispose(): void {
    this.stage?.uniforms.destroy();
    this.stage?.colours.destroy();
  }
}
