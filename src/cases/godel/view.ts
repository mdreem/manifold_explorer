import { blackbodyTable } from "../../bh/blackbody";
import { PARAMS_LENGTH, WAY_LENGTH } from "../../godel/params";
import { viewShader } from "../../godel/shaders";
import { type TracedPeople, tracedPeople } from "../../people/load-traced";
import { PlanetMaps } from "../../render/planet-maps";
import type { CaseContext, DiagramContext, RenderTarget } from "../../shell/case";
import type { Lease } from "../../shell/shared";
import type { View } from "../../shell/split-world";
import { drawGodelDiagram } from "./diagram";
import { type Cast, writeScene } from "./scene";
import type { GodelSim } from "./sim";

/** You (the avatar of all worlds), and the time traveller. */
const PEOPLE = ["male-adult-06", "female-adult-14"] as const;

/** What the view has on the graphics card. */
interface Stage {
  readonly device: GPUDevice;
  readonly pipeline: GPURenderPipeline;
  readonly uniforms: GPUBuffer;
  readonly colours: GPUBuffer;
  readonly way: GPUBuffer;
  readonly maps: PlanetMaps;
  readonly people: Lease<TracedPeople>;
  /** In place of the people until they have loaded. */
  readonly nobody: { readonly buffer: GPUBuffer; readonly looks: GPUTexture };
}

/** Draws what the camera sees: one ray per pixel, found by formula in the fragment shader. */
export class GodelView implements View<GodelSim> {
  private stage?: Stage;
  /** Made again when the Earth's maps or the people have loaded. */
  private bindings?: GPUBindGroup;
  private people?: TracedPeople;
  private cast?: Cast;
  private disposed = false;
  private readonly params = new Float32Array(PARAMS_LENGTH);
  private readonly way = new Float32Array(WAY_LENGTH);

  async init({ gpu }: CaseContext): Promise<void> {
    const { device } = gpu;
    const module = device.createShaderModule({ label: "godel", code: viewShader });
    const pipeline = await device.createRenderPipelineAsync({
      label: "godel",
      layout: "auto",
      vertex: { module, entryPoint: "vs" },
      fragment: { module, entryPoint: "fs", targets: [{ format: gpu.format }] },
      primitive: { topology: "triangle-list" },
    });
    // Only now: a pipeline that fails leaves nothing behind.
    const buffer = (size: number, usage: number) =>
      device.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST });
    const table = blackbodyTable();
    const colours = buffer(table.byteLength, GPUBufferUsage.STORAGE);
    device.queue.writeBuffer(colours, 0, table);
    this.stage = {
      ...{ device, pipeline, colours },
      uniforms: buffer(this.params.byteLength, GPUBufferUsage.UNIFORM),
      way: buffer(this.way.byteLength, GPUBufferUsage.STORAGE),
      maps: new PlanetMaps(device, () => (this.bindings = undefined)),
      people: tracedPeople(device, PEOPLE),
      nobody: {
        buffer: buffer(16, GPUBufferUsage.STORAGE),
        looks: device.createTexture({
          size: [1, 1, 2],
          format: "rgba8unorm",
          usage: GPUTextureUsage.TEXTURE_BINDING,
        }),
      },
    };
    this.stage.people.ready
      .then((people) => {
        if (!people || this.disposed) return;
        this.people = people;
        this.bindings = undefined;
        const walker = people.infos[1];
        this.cast = {
          you: people.starts[0],
          traveller: people.starts[1],
          // Not cut to one loop of the clip: the shader blends moments, also across its end.
          gait: (walked) => (walked / walker.stride) * walker.frames,
        };
      })
      .catch((e: unknown) => console.error("Could not load the people", e));
  }

  render(sim: GodelSim, encoder: GPUCommandEncoder, target: RenderTarget): void {
    if (!this.stage) return;
    const { device, pipeline, uniforms, colours, way, maps, nobody } = this.stage;
    if (sim.k.earth !== "none") maps.load();
    writeScene(this.params, this.way, sim, this.cast, target.width, target.height);
    device.queue.writeBuffer(uniforms, 0, this.params);
    device.queue.writeBuffer(way, 0, this.way);
    const { buffer, looks } = this.people ?? nobody;
    this.bindings ??= device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: uniforms } },
        { binding: 1, resource: { buffer: colours } },
        { binding: 2, resource: looks.createView({ dimension: "2d-array" }) },
        ...maps.entries(),
        { binding: 7, resource: { buffer } },
        { binding: 8, resource: { buffer: way } },
      ],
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

  diagram(sim: GodelSim, d: DiagramContext): void {
    drawGodelDiagram(d, sim);
  }

  dispose(): void {
    this.disposed = true;
    if (!this.stage) return;
    const { uniforms, colours, way, maps, people, nobody } = this.stage;
    for (const x of [uniforms, colours, way, nobody.buffer, nobody.looks]) x.destroy();
    maps.dispose();
    people.release();
  }
}
