import { blackbodyTable } from "../../bh/blackbody";
import { kerrShader } from "../../bh/shaders";
import type { CaseContext, DiagramContext, RenderTarget } from "../../shell/case";
import type { View } from "../../shell/split-world";
import { drawBhDiagram } from "./diagram";
import type { BhKnobs } from "./knobs";
import { DISC_SAMPLES, UNIFORMS, discRadii, discTemperatures, writeUniforms } from "./scene";
import { type BhSim, spinOf } from "./sim";

/** The shader for one kind of centre, ready to draw. */
interface Program {
  readonly pipeline: GPURenderPipeline;
  readonly bindings: GPUBindGroup;
}

/** What the view has on the graphics card. */
interface Stage {
  readonly queue: GPUQueue;
  readonly kerr: Program;
  readonly schwarzschild: Program;
  readonly uniforms: GPUBuffer;
  readonly disc: GPUBuffer;
  readonly colours: GPUBuffer;
}

/** The knobs that the disc's temperatures depend on. */
const discKey = (k: BhKnobs): string =>
  [k.spin, k.body, k.starRadius, k.discIn, k.discOut, k.discT].join("|");

/** Draws what the ship sees: one ray per pixel, traced in the fragment shader. */
export class BhView implements View<BhSim> {
  private stage?: Stage;
  private readonly data = new Float32Array(UNIFORMS);
  /** The disc whose temperatures are on the graphics card. */
  private disc = "";

  /** A benchmark may try another shader. */
  constructor(private readonly shader = kerrShader) {}

  async init({ gpu }: CaseContext): Promise<void> {
    const { device } = gpu;
    const module = device.createShaderModule({ label: "kerr", code: this.shader });
    const buffer = (size: number, usage: number) =>
      device.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST });
    const table = blackbodyTable();
    const uniforms = buffer(this.data.byteLength, GPUBufferUsage.UNIFORM);
    const colours = buffer(table.byteLength, GPUBufferUsage.STORAGE);
    const disc = buffer(DISC_SAMPLES * 4, GPUBufferUsage.STORAGE);
    device.queue.writeBuffer(colours, 0, table);
    // Two specialisations of one shader: a = 0 folds the Kerr field down to Schwarzschild's at
    // compile time. Both draw straight into the single-sampled target: every pixel is one ray,
    // so MSAA would only store the same colour four times.
    const program = async (schwarzschild: boolean): Promise<Program> => {
      const pipeline = await device.createRenderPipelineAsync({
        label: schwarzschild ? "schwarzschild" : "kerr",
        layout: "auto",
        vertex: { module, entryPoint: "vs" },
        fragment: {
          module,
          entryPoint: "fs",
          targets: [{ format: gpu.format }],
          constants: { SCHWARZSCHILD: schwarzschild ? 1 : 0 },
        },
        primitive: { topology: "triangle-list" },
      });
      const bindings = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [uniforms, colours, disc].map((b, binding) => ({
          binding,
          resource: { buffer: b },
        })),
      });
      return { pipeline, bindings };
    };
    const [kerr, schwarzschild] = await Promise.all([program(false), program(true)]);
    this.stage = { queue: device.queue, kerr, schwarzschild, uniforms, disc, colours };
  }

  render(sim: BhSim, encoder: GPUCommandEncoder, target: RenderTarget): void {
    if (!this.stage) return;
    const { queue, kerr, schwarzschild, uniforms, disc } = this.stage;
    const key = discKey(sim.k);
    if (key !== this.disc) {
      this.disc = key;
      queue.writeBuffer(disc, 0, discTemperatures(sim.k));
    }
    writeUniforms(this.data, sim, target.width, target.height);
    queue.writeBuffer(uniforms, 0, this.data);
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: target.resolveView,
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
          loadOp: "clear",
          storeOp: "store",
        },
      ],
      timestampWrites: target.timestampWrites,
    });
    const { pipeline, bindings } = spinOf(sim.k) === 0 ? schwarzschild : kerr;
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindings);
    pass.draw(3);
    pass.end();
  }

  diagram(sim: BhSim, d: DiagramContext): void {
    const { k } = sim;
    const [discIn, discOut] = discRadii(k);
    drawBhDiagram(d, {
      a: spinOf(k),
      state: sim.state,
      forward: sim.forward,
      falling: sim.falling,
      trail: sim.trail,
      disc: k.disc,
      discIn,
      discOut,
      star: k.body === "star" ? k.starRadius : 0,
    });
  }

  dispose(): void {
    this.stage?.uniforms.destroy();
    this.stage?.disc.destroy();
    this.stage?.colours.destroy();
  }
}
