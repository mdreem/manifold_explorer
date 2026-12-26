import { blackbodyTable } from "../../bh/blackbody";
import { FLOW_ROWS, HUES, synchrotronTable } from "../../bh/flow";
import { JET_ROWS, jetTable } from "../../bh/jet";
import { KNOT_COUNT, knotTable } from "../../bh/knots";
import { kerrShader } from "../../bh/shaders";
import type { CaseContext, DiagramContext, RenderTarget } from "../../shell/case";
import type { View } from "../../shell/split-world";
import { drawBhDiagram } from "./diagram";
import type { BhKnobs } from "./knobs";
import { DISC_SAMPLES, UNIFORMS, discRadii, discTemperatures, writeUniforms } from "./scene";
import { flowGas, flowOn, jetsOn, spinOf, thinDiscOn } from "./parts";
import type { BhSim } from "./sim";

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
  readonly jets: Program;
  readonly flow: Program;
  readonly flowAndJets: Program;
  /** With knots in the jets. */
  readonly knottedJets: Program;
  readonly flowAndKnottedJets: Program;
  readonly uniforms: GPUBuffer;
  readonly disc: GPUBuffer;
  readonly colours: GPUBuffer;
  readonly wall: GPUBuffer;
  readonly gas: GPUBuffer;
  readonly hues: GPUBuffer;
  readonly knots: GPUBuffer;
}

/** The knobs that the disc's temperatures depend on. */
const discKey = (k: BhKnobs): string =>
  [k.spin, k.body, k.starRadius, k.discIn, k.discOut, k.discT, k.discPull].join("|");

/** Draws what the ship sees: one ray per pixel, traced in the fragment shader. */
export class BhView implements View<BhSim> {
  private stage?: Stage;
  private readonly data = new Float32Array(UNIFORMS);
  /** The disc whose temperatures are on the graphics card. */
  private disc = "";
  /** The jets whose plasma is on the graphics card. */
  private jets = "";
  /** The thick flow whose gas is on the graphics card. */
  private flow?: Float32Array<ArrayBuffer>;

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
    const wall = buffer(JET_ROWS * 48, GPUBufferUsage.STORAGE);
    const gas = buffer(FLOW_ROWS * 32, GPUBufferUsage.STORAGE);
    const hues = buffer(HUES * 32, GPUBufferUsage.STORAGE);
    const knots = buffer(KNOT_COUNT * 16, GPUBufferUsage.STORAGE);
    device.queue.writeBuffer(colours, 0, table);
    device.queue.writeBuffer(hues, 0, synchrotronTable());
    device.queue.writeBuffer(knots, 0, knotTable());
    // Specialisations of one shader: a = 0 folds the Kerr field down to Schwarzschild's at compile
    // time, and only a hole with jets or a thick flow pays for them. All draw straight into the
    // single-sampled target: every pixel is one ray, so MSAA would only store the same colour four
    // times.
    const program = async (label: string, constants: Record<string, number>): Promise<Program> => {
      const pipeline = await device.createRenderPipelineAsync({
        label,
        layout: "auto",
        vertex: { module, entryPoint: "vs" },
        fragment: {
          module,
          entryPoint: "fs",
          targets: [{ format: gpu.format }],
          constants,
        },
        primitive: { topology: "triangle-list" },
      });
      const bindings = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [uniforms, colours, disc, wall, gas, hues, knots].map((b, binding) => ({
          binding,
          resource: { buffer: b },
        })),
      });
      return { pipeline, bindings };
    };
    const [kerr, schwarzschild, jets, knottedJets, flow, flowAndJets, flowAndKnottedJets] =
      await Promise.all([
        program("kerr", {}),
        program("schwarzschild", { SCHWARZSCHILD: 1 }),
        program("kerr with jets", { JETS: 1 }),
        program("kerr with knots in the jets", { JETS: 1, KNOTS: 1 }),
        program("kerr with thick flow", { FLOW: 1 }),
        program("kerr with thick flow and jets", { FLOW: 1, JETS: 1 }),
        program("kerr with thick flow and knots", { FLOW: 1, JETS: 1, KNOTS: 1 }),
      ]);
    this.stage = {
      queue: device.queue,
      kerr,
      schwarzschild,
      jets,
      knottedJets,
      flow,
      flowAndJets,
      flowAndKnottedJets,
      uniforms,
      disc,
      colours,
      wall,
      gas,
      hues,
      knots,
    };
  }

  render(sim: BhSim, encoder: GPUCommandEncoder, target: RenderTarget): void {
    if (!this.stage) return;
    const { queue, uniforms, disc, wall, gas } = this.stage;
    const key = discKey(sim.k);
    if (key !== this.disc) {
      this.disc = key;
      queue.writeBuffer(disc, 0, discTemperatures(sim.k));
    }
    const withJets = jetsOn(sim.k);
    const jetKey = [sim.k.spin, sim.k.jetGamma, sim.k.jetReach].join("|");
    if (withJets && jetKey !== this.jets) {
      this.jets = jetKey;
      queue.writeBuffer(wall, 0, jetTable(spinOf(sim.k), sim.k.jetGamma, Number(sim.k.jetReach)));
    }
    const withFlow = flowOn(sim.k);
    const table = withFlow ? flowGas(sim.k) : this.flow;
    if (table && table !== this.flow) {
      this.flow = table;
      queue.writeBuffer(gas, 0, table);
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
    const { pipeline, bindings } = this.program(this.stage, sim.k);
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindings);
    pass.draw(3);
    pass.end();
  }

  private program(stage: Stage, k: BhKnobs): Program {
    const knots = k.jetKnots > 1;
    if (flowOn(k) && jetsOn(k)) return knots ? stage.flowAndKnottedJets : stage.flowAndJets;
    if (flowOn(k)) return stage.flow;
    if (jetsOn(k)) return knots ? stage.knottedJets : stage.jets;
    return spinOf(k) === 0 ? stage.schwarzschild : stage.kerr;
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
      disc: thinDiscOn(k),
      flow: flowOn(k),
      discIn,
      discOut,
      jets: jetsOn(k),
      star: k.body === "star" ? k.starRadius : 0,
    });
  }

  dispose(): void {
    this.stage?.uniforms.destroy();
    this.stage?.disc.destroy();
    this.stage?.colours.destroy();
    this.stage?.wall.destroy();
    this.stage?.gas.destroy();
    this.stage?.hues.destroy();
    this.stage?.knots.destroy();
  }
}
