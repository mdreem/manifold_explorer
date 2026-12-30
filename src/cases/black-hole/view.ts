import { blackbodyTable } from "../../bh/blackbody";
import { FLOW_ROWS, HUES, synchrotronTable } from "../../bh/flow";
import { JET_ROWS, jetTable } from "../../bh/jet";
import { KNOT_COUNT, knotTable } from "../../bh/knots";
import { kerrShader } from "../../bh/shaders";
import { loadStarTable } from "../../render/real-stars";
import type { CaseContext, DiagramContext, RenderTarget } from "../../shell/case";
import type { View } from "../../shell/split-world";
import { drawBhDiagram } from "./diagram";
import type { BhKnobs } from "./knobs";
import { DISC_SAMPLES, UNIFORMS, discRadii, discTable, writeUniforms } from "./scene";
import { flowGas, flowOn, jetsOn, spinOf, streaksOn, thinDiscOn } from "./parts";
import type { BhSim } from "./sim";

/** The shader for one kind of centre, ready to draw. */
interface Program {
  readonly pipeline: GPURenderPipeline;
  readonly bindings: GPUBindGroup;
}

/** What a specialised version of the shader can have (the overrides in src/bh/wgsl/kerr.wgsl). */
type Feature = "SCHWARZSCHILD" | "STREAKS" | "FLOW" | "JETS" | "KNOTS";

/** All that the knobs can ask for. Only the thin disc has streaks, and only spin brings jets. */
const VARIANTS: readonly (readonly Feature[])[] = [
  ...[[], ["STREAKS"], ["FLOW"]].flatMap((disc) =>
    [[], ["JETS"], ["JETS", "KNOTS"]].map((jets) => [...disc, ...jets] as Feature[]),
  ),
  ["SCHWARZSCHILD"],
  ["SCHWARZSCHILD", "STREAKS"],
];
const nameOf = (features: readonly Feature[]): string => ["kerr", ...features].join(" ");

/** What the knobs need. */
function featuresOf(k: BhKnobs): Feature[] {
  const disc: Feature[] = flowOn(k) ? ["FLOW"] : streaksOn(k) ? ["STREAKS"] : [];
  if (jetsOn(k)) return [...disc, "JETS", ...(k.jetKnots > 1 ? (["KNOTS"] as const) : [])];
  // The thick flow's light is added up by the tracers for spin, which do without it too.
  return spinOf(k) === 0 && !flowOn(k) ? ["SCHWARZSCHILD", ...disc] : disc;
}

/** What the view has on the graphics card. */
interface Stage {
  readonly queue: GPUQueue;
  /** By `nameOf` their features. */
  readonly programs: ReadonlyMap<string, Program>;
  readonly uniforms: GPUBuffer;
  readonly disc: GPUBuffer;
  readonly colours: GPUBuffer;
  readonly wall: GPUBuffer;
  readonly gas: GPUBuffer;
  readonly hues: GPUBuffer;
  readonly knots: GPUBuffer;
  readonly stars: GPUBuffer;
}

/** The knobs that the thin disc's table depends on. */
const discKey = (k: BhKnobs): string =>
  [k.spin, k.body, k.starRadius, k.discIn, k.discOut, k.discT, k.discPull].join("|");

/** Draws what the ship sees: one ray per pixel, traced in the fragment shader. */
export class BhView implements View<BhSim> {
  private stage?: Stage;
  private readonly data = new Float32Array(UNIFORMS);
  /** The disc whose table is on the graphics card. */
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
    // Specialisations of one shader: a = 0 folds the Kerr field down to Schwarzschild's at compile
    // time, and only a picture with jets, a thick flow or streaks pays for them. All draw straight into the
    // single-sampled target: every pixel is one ray, so MSAA would only store the same colour four
    // times.
    const compile = async (features: readonly Feature[]): Promise<[string, GPURenderPipeline]> => {
      const label = nameOf(features);
      const pipeline = await device.createRenderPipelineAsync({
        label,
        layout: "auto",
        vertex: { module, entryPoint: "vs" },
        fragment: {
          module,
          entryPoint: "fs",
          targets: [{ format: gpu.format }],
          constants: Object.fromEntries(features.map((f) => [f, 1])),
        },
        primitive: { topology: "triangle-list" },
      });
      return [label, pipeline];
    };
    const [pipelines, sky] = await Promise.all([
      Promise.all(VARIANTS.map(compile)),
      loadStarTable(),
    ]);
    // Only now: a pipeline that fails leaves nothing behind.
    const buffer = (size: number, usage: number) =>
      device.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST });
    const table = blackbodyTable();
    const uniforms = buffer(this.data.byteLength, GPUBufferUsage.UNIFORM);
    const colours = buffer(table.byteLength, GPUBufferUsage.STORAGE);
    const disc = buffer(DISC_SAMPLES * 16, GPUBufferUsage.STORAGE);
    const wall = buffer(JET_ROWS * 48, GPUBufferUsage.STORAGE);
    const gas = buffer(FLOW_ROWS * 32, GPUBufferUsage.STORAGE);
    const hues = buffer(HUES * 32, GPUBufferUsage.STORAGE);
    const knots = buffer(KNOT_COUNT * 16, GPUBufferUsage.STORAGE);
    const stars = buffer(sky.byteLength, GPUBufferUsage.STORAGE);
    device.queue.writeBuffer(stars, 0, sky);
    device.queue.writeBuffer(colours, 0, table);
    device.queue.writeBuffer(hues, 0, synchrotronTable());
    device.queue.writeBuffer(knots, 0, knotTable());
    const programs = new Map<string, Program>();
    for (const [label, pipeline] of pipelines) {
      const bindings = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [uniforms, colours, disc, wall, gas, hues, knots, stars].map((b, binding) => ({
          binding,
          resource: { buffer: b },
        })),
      });
      programs.set(label, { pipeline, bindings });
    }
    this.stage = {
      queue: device.queue,
      programs,
      uniforms,
      disc,
      colours,
      wall,
      gas,
      hues,
      knots,
      stars,
    };
  }

  render(sim: BhSim, encoder: GPUCommandEncoder, target: RenderTarget): void {
    if (!this.stage) return;
    const { queue, uniforms, disc, wall, gas } = this.stage;
    const key = discKey(sim.k);
    if (key !== this.disc) {
      this.disc = key;
      queue.writeBuffer(disc, 0, discTable(sim.k));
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
    const program = this.stage.programs.get(nameOf(featuresOf(sim.k)));
    if (!program) throw new Error(`no shader for ${nameOf(featuresOf(sim.k))}`);
    pass.setPipeline(program.pipeline);
    pass.setBindGroup(0, program.bindings);
    pass.draw(3);
    pass.end();
  }

  diagram(sim: BhSim, d: DiagramContext): void {
    const { k } = sim;
    const [discIn, discOut] = discRadii(k);
    drawBhDiagram(d, {
      a: spinOf(k),
      state: sim.state,
      axes: sim.axes,
      camera: sim.cameraFrame(),
      fovY: (k.fov * Math.PI) / 180,
      bending: k.bending,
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
    this.stage?.stars.destroy();
  }
}
