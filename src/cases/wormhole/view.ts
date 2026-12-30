import { blackbodyTable } from "../../bh/blackbody";
import type { CaseContext, DiagramContext, RenderTarget } from "../../shell/case";
import type { View } from "../../shell/split-world";
import { PARAMS_LENGTH, TABLE_STRIDE } from "../../wormhole/params";
import { PlanetMaps } from "../../render/planet-maps";
import { buildShader, viewShader } from "../../wormhole/shaders";
import { drawWormholeDiagram } from "./diagram";
import { planetOf, raysOf, seenAtRest, shapeOf, writeUniforms } from "./scene";
import type { WormholeSim } from "./sim";

/** What the view has on the graphics card for good. */
interface Stage {
  readonly device: GPUDevice;
  readonly trace: GPUComputePipeline;
  readonly draw: GPURenderPipeline;
  readonly uniforms: GPUBuffer;
  readonly colours: GPUBuffer;
  readonly maps: PlanetMaps;
}

/** The table of rays, for one number of them. */
interface Table {
  readonly rays: number;
  readonly buffer: GPUBuffer;
  readonly bindings: GPUBindGroup;
}

/** The size of a workgroup in wgsl/build.wgsl. */
const WORKGROUP = 64;

const buffers = (...list: GPUBuffer[]) =>
  list.map((buffer, binding) => ({ binding, resource: { buffer } }));

/**
 * Draws what the ship sees. Space is round, so a ray is known by one angle: a compute pass traces
 * a table of rays for each picture, and every pixel looks its own one up.
 */
export class WormholeView implements View<WormholeSim> {
  private stage?: Stage;
  private table?: Table;
  /** Made again when the table or the planet's maps are new. */
  private bindings?: GPUBindGroup;
  private readonly data = new Float32Array(PARAMS_LENGTH);

  async init({ gpu }: CaseContext): Promise<void> {
    const { device } = gpu;
    const module = device.createShaderModule({ label: "wormhole view", code: viewShader });
    const [trace, draw] = await Promise.all([
      device.createComputePipelineAsync({
        label: "wormhole table",
        layout: "auto",
        compute: {
          module: device.createShaderModule({ label: "wormhole build", code: buildShader }),
          entryPoint: "build",
        },
      }),
      device.createRenderPipelineAsync({
        label: "wormhole view",
        layout: "auto",
        vertex: { module, entryPoint: "vs" },
        fragment: { module, entryPoint: "fs", targets: [{ format: gpu.format }] },
        primitive: { topology: "triangle-list" },
      }),
    ]);
    // Only now: a pipeline that fails leaves nothing behind.
    const buffer = (size: number, usage: number) =>
      device.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST });
    const lut = blackbodyTable();
    const uniforms = buffer(this.data.byteLength, GPUBufferUsage.UNIFORM);
    const colours = buffer(lut.byteLength, GPUBufferUsage.STORAGE);
    device.queue.writeBuffer(colours, 0, lut);
    const maps = new PlanetMaps(device, () => (this.bindings = undefined));
    this.stage = { device, trace, draw, uniforms, colours, maps };
  }

  private tableOf(rays: number, { device, trace, uniforms }: Stage): Table {
    if (this.table?.rays === rays) return this.table;
    this.table?.buffer.destroy();
    const buffer = device.createBuffer({
      size: rays * TABLE_STRIDE,
      usage: GPUBufferUsage.STORAGE,
    });
    const bindings = device.createBindGroup({
      layout: trace.getBindGroupLayout(0),
      entries: buffers(uniforms, buffer),
    });
    this.bindings = undefined;
    return (this.table = { rays, buffer, bindings });
  }

  render(sim: WormholeSim, encoder: GPUCommandEncoder, target: RenderTarget): void {
    if (!this.stage) return;
    const { device, trace, draw, uniforms, colours, maps } = this.stage;
    const table = this.tableOf(raysOf(sim.k), this.stage);
    if (sim.k.object === "planet") maps.load();
    writeUniforms(this.data, sim, target.width, target.height);
    device.queue.writeBuffer(uniforms, 0, this.data);

    const compute = encoder.beginComputePass();
    compute.setPipeline(trace);
    compute.setBindGroup(0, table.bindings);
    compute.dispatchWorkgroups(Math.ceil(table.rays / WORKGROUP));
    compute.end();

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
    this.bindings ??= device.createBindGroup({
      layout: draw.getBindGroupLayout(0),
      entries: [...buffers(uniforms, table.buffer, colours), ...maps.entries()],
    });
    pass.setPipeline(draw);
    pass.setBindGroup(0, this.bindings);
    pass.draw(3);
    pass.end();
  }

  diagram(sim: WormholeSim, d: DiagramContext): void {
    const { k, ship, trail } = sim;
    drawWormholeDiagram(d, {
      shape: shapeOf(k),
      ship,
      fovY: (k.fov * Math.PI) / 180,
      atRest: (v) => seenAtRest(sim, v),
      trail,
      object: planetOf(k),
    });
  }

  dispose(): void {
    this.table?.buffer.destroy();
    this.stage?.uniforms.destroy();
    this.stage?.colours.destroy();
    this.stage?.maps.dispose();
  }
}
