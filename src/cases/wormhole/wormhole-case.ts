import { substeps } from "../../shell/substeps";
import {
  easeVelocity,
  flySpeedKnob,
  flyTarget,
  inAxes,
  lookAxes,
  parseAxes,
} from "../../shell/motion";
import { decodeNumbers, encodeNumbers } from "../../shell/url-state";
import { type About, type ControlSet, FLY } from "../../shell/controls";
import { type Shape, type Ship, move, radius } from "../../wormhole/geometry";
import { PARAMS_LENGTH, TABLE_STRIDE, packParams } from "../../wormhole/params";
import { PlanetMaps } from "../../wormhole/planet";
import { buildShader, viewShader } from "../../wormhole/shaders";
import { BLUE_MARBLE } from "../../shell/credits";
import type {
  Case,
  DiagramContext,
  Gpu,
  KnobDef,
  KnobValues,
  RenderTarget,
  CaseContext,
  SpeedReadout,
} from "../../shell/case";
import type { InputFrame } from "../../shell/input";
import { drawWormholeDiagram } from "./diagram";
import { boostFrame } from "../../math/boost";
import { blackbodyTable } from "../../bh/blackbody";
import { DOPPLER_KNOB, boostKnobs } from "../observer-boost";
import { travelReadout } from "../speed-readout";

/** Longest simulation step, in seconds. A frame is covered exactly, in steps no longer than this. */
const SIM_STEP = 1 / 60;

type Vec3 = [number, number, number];

const cross = (u: Vec3, v: Vec3): Vec3 => [
  u[1] * v[2] - u[2] * v[1],
  u[2] * v[0] - u[0] * v[2],
  u[0] * v[1] - u[1] * v[0],
];
const norm = (u: Vec3): Vec3 => {
  const l = Math.hypot(...u);
  return [u[0] / l, u[1] / l, u[2] / l];
};

/** Where the planet sits: about 14° off the start's line through the throat. */
const OBJECT_DIRECTION = norm([1, 0.22, 0.12]);
/** Top flight speed far out, in units of (throat radius + half-length) per second. */
const MAX_SCALE = 3;

/**
 * #9: a traversable wormhole joining two universes, each with its own sky. Light and ship
 * follow the same spatial geodesics (there is no gravity here); the view comes from a
 * per-frame table of rays over one angle, filled by a compute pass.
 */
export class WormholeCase implements Case {
  readonly knobs: readonly KnobDef[] = [
    {
      kind: "select",
      key: "shape",
      hint: "Ellis: the simplest throat, set by its radius alone. Interstellar: a longer throat with mass outside it, as built for the film; it adds the throat length and lensing mass knobs.",
      primary: true,
      label: "Wormhole",
      options: { "Ellis (r² = ρ² + ℓ²)": "ellis", "Interstellar (Dneg)": "dneg" },
      default: "dneg",
      presets: {
        ellis: { rho: 1 },
        dneg: { rho: 1, length: 0.5, mass: 0.3 },
      },
    },
    {
      kind: "number",
      key: "rho",
      basic: true,
      hint: "Radius of the throat at its narrowest.",
      label: "Throat radius ρ",
      min: 0.2,
      max: 5,
      step: 0.05,
      default: 1,
    },
    {
      kind: "number",
      key: "length",
      basic: true,
      hint: "Half the length of the Interstellar throat's cylinder.",
      label: "Throat half-length a",
      min: 0,
      max: 5,
      step: 0.05,
      default: 0.5,
      visible: (v) => v.shape === "dneg",
    },
    {
      kind: "number",
      key: "mass",
      basic: true,
      hint: "Mass outside the throat that bends light like a star would.",
      label: "Lensing mass M",
      min: 0.02,
      max: 2,
      step: 0.01,
      default: 0.3,
      visible: (v) => v.shape === "dneg",
    },
    {
      kind: "select",
      key: "sky",
      basic: true,
      label: "Skies",
      options: { "Stars (cool / warm)": "stars", "Checker (blue / orange)": "grid" },
      default: "stars",
    },
    {
      kind: "select",
      key: "object",
      basic: true,
      hint: "A planet a little way out on the far side, to see through the throat and to fly past.",
      label: "Object",
      options: { None: "none", "Planet on the other side": "planet" },
      default: "planet",
    },
    {
      kind: "number",
      key: "objectDistance",
      hint: "How far beyond the far mouth of the throat the planet sits.",
      label: "Planet distance",
      min: 2,
      max: 60,
      step: 0.5,
      default: 12,
      visible: (v) => v.object === "planet",
    },
    {
      kind: "number",
      key: "objectSize",
      label: "Planet radius",
      min: 0.2,
      max: 5,
      step: 0.1,
      default: 1.5,
      visible: (v) => v.object === "planet",
    },
    flySpeedKnob(
      "Speed",
      { min: 0.1, max: 10, step: 0.1, default: 1 },
      "Far from the throat you go faster, up to a limit.",
    ),
    ...boostKnobs(
      { "Where you look": "view", "Along −ℓ (home → other side)": "throat" },
      "Flying with the keys only changes where you are and adds nothing to it.",
    ),
    DOPPLER_KNOB,
    {
      kind: "number",
      key: "table",
      hint: "Rays traced each frame; every pixel looks up the nearest one. More is sharper.",
      folder: "Quality",
      label: "Rays in the table",
      min: 256,
      max: 8192,
      step: 256,
      default: 2048,
    },
    {
      kind: "number",
      key: "stepScale",
      hint: "Step length as a fraction of the radius. Smaller is slower and more accurate.",
      folder: "Quality",
      label: "Step size (× r)",
      min: 0.005,
      max: 0.1,
      step: 0.005,
      default: 0.02,
    },
    {
      kind: "number",
      key: "fov",
      folder: "Quality",
      label: "Field of view (°)",
      min: 30,
      max: 120,
      step: 1,
      default: 75,
    },
    {
      kind: "number",
      key: "renderScale",
      hint: "Draws fewer pixels and scales them up, for speed on slower GPUs.",
      folder: "Quality",
      label: "Render scale",
      min: 0.25,
      max: 1,
      step: 0.05,
      default: 1,
    },
    {
      kind: "number",
      key: "exposure",
      folder: "Quality",
      label: "Exposure",
      min: 0.2,
      max: 8,
      step: 0.1,
      default: 1,
    },
  ];
  readonly about: About = {
    title: "Wormhole",
    summary:
      "A traversable throat joins two universes, each with its own sky: cool and blue on this side, warm with a red nebula on the other. Light passing through or near the throat is bent, so the other universe appears as a lensed disc, and once through, your own universe does.",
    tryThis: [
      "Fly through the throat and look back at the universe you came from.",
      "Compare the Ellis wormhole with the longer one built for Interstellar.",
      "Open the map (M) to see where you are on the embedding diagram.",
      "Under Observer boost, boost along −ℓ at 0.9 c: the other universe shrinks to a small disc ahead while your sky crowds forward and turns blue.",
      "Fly round the planet to its night side: cities light up beyond the sunset.",
    ],
    credits: [BLUE_MARBLE],
  };

  controls(): ControlSet {
    return FLY;
  }

  private gpu?: Gpu;
  private buildPipeline?: GPUComputePipeline;
  private viewPipeline?: GPURenderPipeline;
  private uniforms?: GPUBuffer;
  private table?: GPUBuffer;
  private tableSize = 0;
  private buildGroup?: GPUBindGroup;
  private viewGroup?: GPUBindGroup;
  private readonly data = new Float32Array(PARAMS_LENGTH);
  private lutBuffer?: GPUBuffer;
  private maps?: PlanetMaps;
  private k: KnobValues = {};
  private ship!: Ship;
  private started = false;
  private time = 0;
  private trail: { l: number; n: Vec3 }[] = [];
  private trailClock = 0;

  async init(ctx: CaseContext): Promise<void> {
    const gpu = ctx.gpu;
    this.gpu = gpu;
    const device = gpu.device;
    this.uniforms = device.createBuffer({
      size: this.data.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.buildPipeline = await device.createComputePipelineAsync({
      label: "wormhole table",
      layout: "auto",
      compute: {
        module: device.createShaderModule({ label: "wormhole build", code: buildShader }),
        entryPoint: "build",
      },
    });
    const lut = blackbodyTable();
    this.lutBuffer = device.createBuffer({
      size: lut.byteLength,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(this.lutBuffer, 0, lut);
    // Bound with the table, on the next frame.
    this.maps = new PlanetMaps(device, () => (this.viewGroup = undefined));
    const module = device.createShaderModule({ label: "wormhole view", code: viewShader });
    this.viewPipeline = await device.createRenderPipelineAsync({
      label: "wormhole view",
      layout: "auto",
      vertex: { module, entryPoint: "vs" },
      fragment: { module, entryPoint: "fs", targets: [{ format: gpu.format }] },
      primitive: { topology: "triangle-list" },
    });
  }

  private ensureTable(size: number): void {
    if (this.table && this.tableSize === size) return;
    this.table?.destroy();
    const device = this.gpu!.device;
    this.tableSize = size;
    this.table = device.createBuffer({ size: size * TABLE_STRIDE, usage: GPUBufferUsage.STORAGE });
    this.buildGroup = device.createBindGroup({
      layout: this.buildPipeline!.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniforms! } },
        { binding: 1, resource: { buffer: this.table } },
      ],
    });
    this.viewGroup = undefined;
  }

  private bindView(): GPUBindGroup {
    return (this.viewGroup ??= this.gpu!.device.createBindGroup({
      layout: this.viewPipeline!.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniforms! } },
        { binding: 1, resource: { buffer: this.table! } },
        { binding: 2, resource: { buffer: this.lutBuffer! } },
        ...this.maps!.entries(),
      ],
    }));
  }

  private shape(): Shape {
    const k = this.k;
    const ellis = k.shape === "ellis";
    return {
      kind: ellis ? "ellis" : "dneg",
      rho: k.rho as number,
      // Ellis has no cylinder: a hidden half-length left over from the Interstellar shape must
      // not move the planet, the start or the speed cap.
      a: ellis ? 0 : (k.length as number),
      m: k.mass as number,
    };
  }

  /**
   * The planet on the far side, if shown: its centre's ℓ, its direction in the picture
   * (a little off the line straight through the throat from the start, so it is not hidden
   * behind its own lensed images) and its radius.
   */
  private object(): { l: number; m: Vec3; size: number } | undefined {
    const k = this.k;
    if (k.object !== "planet") return undefined;
    const s = this.shape();
    return {
      l: -(s.a + (k.objectDistance as number)),
      m: OBJECT_DIRECTION,
      size: k.objectSize as number,
    };
  }

  /** Six throat radii out in the upper universe, looking at the throat. */
  reset(): void {
    const rho = this.k.rho as number;
    const n: Vec3 = [1, 0, 0];
    const back: Vec3 = [1, 0, 0];
    const up: Vec3 = [0, 0, 1];
    this.ship = { l: 6 * rho + this.shape().a, n, axes: [cross(up, back), up, back] };
    this.side = 1;
    this.nearFrom = undefined;
    this.velocity = [0, 0, 0];
    this.trail = [];
  }

  benchmark(): void {
    this.reset();
  }

  readonly mapOnStart = true;
  private velocity = [0, 0, 0];
  /** Units of ℓ per second at velocity 1: smaller near the throat. */
  private pace = 0;
  private readonly news: string[] = [];
  private side = 1;
  /** The side the ship was on when it came near the throat (0 once it crossed), until it leaves. */
  private nearFrom?: number;

  status(): string {
    if (!this.ship) return "";
    const l = this.ship.l;
    const where = l >= 0 ? "home side" : "far side";
    return `${Math.abs(l).toFixed(2)} from the throat · ${where}`;
  }

  speed(): SpeedReadout {
    const beta = (this.k.beta as number) ?? 0;
    return travelReadout(this.pace * Math.hypot(...this.velocity), this.k, {
      unit: "units/s",
      view: this.boostDirection().map((x) => beta * x) as Vec3,
    });
  }

  private readonly reached: string[] = [];

  achieved(): string[] {
    return this.reached.splice(0);
  }

  events(): string[] {
    return this.news.splice(0);
  }

  private watchSide(): void {
    const s = this.shape();
    const al = Math.abs(this.ship.l);
    // Within one throat radius of the mouth: remember the side, to notice a swing-around.
    if (al < s.a + s.rho) this.nearFrom ??= this.side;
    const side = this.ship.l >= 0 ? 1 : -1;
    if (al > s.a + 3 * s.rho && this.nearFrom !== undefined) {
      if (this.nearFrom === side) {
        this.news.push(
          "You swung around the throat instead of through it. Only paths aimed close enough to its centre (b = r·sin α below ρ) get through: the narrower the throat, the more exactly you must aim.",
        );
      }
      this.nearFrom = undefined;
    }
    if (side === this.side) return;
    this.side = side;
    // Crossed: not a swing-around, whichever way it leaves the mouth.
    this.nearFrom = 0;
    this.reached.push(side < 0 ? "through" : "back");
    this.news.push(
      side < 0
        ? "Through the throat: this is the other universe. Look back at the one you left."
        : "Back through the throat, in your home universe.",
    );
  }

  readonly poseVersion = 1;

  getPose(): string {
    const { l, n, axes } = this.ship;
    return encodeNumbers([l, ...n, ...axes.flat()]);
  }

  setPose(pose: string): boolean {
    const xs = decodeNumbers(pose, 13);
    if (!xs) return false;
    const n = norm([xs[1], xs[2], xs[3]]);
    const axes = parseAxes(xs.slice(7, 10), xs.slice(10, 13));
    if (!axes || !n.every(Number.isFinite)) return false;
    const ship = { l: xs[0], n, axes };
    this.ship = ship;
    this.velocity = [0, 0, 0];
    this.side = xs[0] >= 0 ? 1 : -1;
    this.nearFrom = undefined;
    return true;
  }

  update(dt: number, input: InputFrame, k: KnobValues): void {
    this.k = k;
    if (!this.started) {
      this.started = true;
      this.reset();
    }
    this.time += dt;
    this.ship = { ...this.ship, axes: lookAxes(this.ship.axes, input.look) };
    // Speed is in throat radii per second (or a quarter of the local radius, far out), eased
    // like every other flight.
    const target = flyTarget(input, k.speed as number);
    const s = this.shape();
    substeps(dt, SIM_STEP, (h) => {
      easeVelocity(this.velocity, target, h);
      const v = inAxes(this.ship.axes, this.velocity);
      const len = Math.hypot(...v);
      if (len < 1e-4) return;
      // Capped: an uncapped quarter of r grows exponentially once you head out, and an empty
      // sky shows no motion at all, so you would race off with nothing to see.
      this.pace = Math.max(
        s.rho,
        Math.min(0.25 * radius(s, this.ship.l)[0], MAX_SCALE * (s.rho + s.a)),
      );
      this.ship = move(s, this.ship, norm(v), len * h * this.pace);
    });
    this.watchSide();
    this.trailClock += dt;
    if (this.trailClock > 0.1) {
      this.trailClock = 0;
      this.trail.push({ l: this.ship.l, n: this.ship.n });
      if (this.trail.length > 400) this.trail.shift();
    }
  }

  diagram(d: DiagramContext): void {
    if (!this.ship) return;
    drawWormholeDiagram(d, {
      shape: this.shape(),
      ship: this.ship,
      fov: ((this.k.fov as number) * Math.PI) / 180,
      trail: this.trail,
      object: this.object(),
    });
  }

  /** The way the boost goes, in the camera's axes (right, up, back). */
  private boostDirection(): number[] {
    if (this.k.boostDir !== "throat") return [0, 0, -1]; // forward = −back
    // −n, the direction of decreasing ℓ: towards the throat from home, and on away from it
    // once through, so the boost does not flip as you cross.
    const { axes, n } = this.ship;
    return axes.map((a) => -(a[0] * n[0] + a[1] * n[1] + a[2] * n[2]));
  }

  /**
   * The camera's tetrad as (x, y, z; t) in the picture: at rest, (0, 0, 0, 1) and the ship's
   * axes; boosted by the Observer boost knobs. The ship itself does not move with the boost.
   */
  private cameraFrame(): Float64Array[] {
    const { axes } = this.ship;
    const e = [[0, 0, 0, 1], ...axes.map((a) => [...a, 0])];
    const beta = (this.k.beta as number) ?? 0;
    if (!beta) return e.map((v) => Float64Array.from(v));
    return boostFrame(e, this.boostDirection(), beta);
  }

  render(encoder: GPUCommandEncoder, target: RenderTarget): void {
    if (!this.viewPipeline || !this.ship) return;
    const k = this.k;
    const size = Math.round(k.table as number);
    this.ensureTable(size);
    if (k.object === "planet") this.maps!.load();
    const fy = 1 / Math.tan(((k.fov as number) * Math.PI) / 360);
    packParams(this.data, {
      shape: this.shape(),
      l: this.ship.l,
      n: this.ship.n,
      frame: this.cameraFrame(),
      fx: (fy * target.height) / target.width,
      fy,
      pixel: 2 / (fy * target.height),
      time: this.time,
      tableSize: size,
      stepScale: k.stepScale as number,
      grid: k.sky === "grid",
      exposure: k.exposure as number,
      doppler: k.doppler as boolean,
      object: this.object(),
    });
    this.gpu!.device.queue.writeBuffer(this.uniforms!, 0, this.data);

    const compute = encoder.beginComputePass();
    compute.setPipeline(this.buildPipeline!);
    compute.setBindGroup(0, this.buildGroup!);
    compute.dispatchWorkgroups(Math.ceil(size / 64));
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
    pass.setPipeline(this.viewPipeline);
    pass.setBindGroup(0, this.bindView());
    pass.draw(3);
    pass.end();
  }

  dispose(): void {
    this.uniforms?.destroy();
    this.table?.destroy();
    this.lutBuffer?.destroy();
    this.maps?.dispose();
  }
}
