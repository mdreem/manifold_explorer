import { blackbodyTable } from "../../bh/blackbody";
import { PARAMS_LENGTH } from "../../neutron/params";
import { viewShader } from "../../neutron/shaders";
import { PlanetMaps } from "../../render/planet-maps";
import type { CaseContext, DiagramContext, RenderTarget } from "../../shell/case";
import type { View } from "../../shell/split-world";
import { drawStarDiagram } from "./diagram";
import { writeUniforms } from "./scene";
import type { StarSim } from "./sim";

/** What the view has on the graphics card. */
interface Stage {
  readonly device: GPUDevice;
  readonly pipeline: GPURenderPipeline;
  readonly uniforms: GPUBuffer;
  readonly colours: GPUBuffer;
  readonly maps: PlanetMaps;
}

/** Draws what the camera sees: one ray per pixel, traced in the fragment shader. */
export class StarView implements View<StarSim> {
  private stage?: Stage;
  /** Made again when the map of the Earth has loaded. */
  private bindings?: GPUBindGroup;
  private readonly data = new Float32Array(PARAMS_LENGTH);

  async init({ gpu }: CaseContext): Promise<void> {
    const { device } = gpu;
    const module = device.createShaderModule({ label: "neutron star", code: viewShader });
    const pipeline = await device.createRenderPipelineAsync({
      label: "neutron star",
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
    const maps = new PlanetMaps(device, () => (this.bindings = undefined));
    this.stage = { device, pipeline, uniforms, colours, maps };
  }

  render(sim: StarSim, encoder: GPUCommandEncoder, target: RenderTarget): void {
    if (!this.stage) return;
    const { device, pipeline, uniforms, colours, maps } = this.stage;
    if (sim.k.paint === "earth") maps.load();
    writeUniforms(this.data, sim, target.width, target.height);
    device.queue.writeBuffer(uniforms, 0, this.data);
    // Of the maps only the ground is needed.
    const [sampler, ground] = maps.entries().map((e) => e.resource);
    this.bindings ??= device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [{ buffer: uniforms }, { buffer: colours }, sampler, ground].map(
        (resource, binding) => ({ binding, resource }),
      ),
    });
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
    pass.setBindGroup(0, this.bindings);
    pass.draw(3);
    pass.end();
  }

  diagram(sim: StarSim, d: DiagramContext): void {
    drawStarDiagram(d, sim);
  }

  dispose(): void {
    this.stage?.uniforms.destroy();
    this.stage?.colours.destroy();
    this.stage?.maps.dispose();
  }
}
