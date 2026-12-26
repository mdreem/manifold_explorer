import { STATIC_BOOST_KNOBS, boostOf } from "../observer-boost";
import { travelReadout } from "../speed-readout";
import { FixedStep } from "../../shell/fixed-step";
import { easeVelocity, flySpeedKnob, flyTarget, inAxes, lookAxes } from "../../shell/motion";
import { decodeNumbers, encodeNumbers } from "../../shell/url-state";
import { type About, type ControlSet, FLY } from "../../shell/controls";
import {
  type Geom,
  type Lattice,
  type Vec3,
  nilLattice,
  solLattice,
  travel,
  wrap,
} from "../../thurston/geometry";
import { blackbodyTable } from "../../bh/blackbody";
import { marchShader } from "../../thurston/shaders";
import type {
  Case,
  Gpu,
  KnobDef,
  KnobValues,
  RenderTarget,
  CaseContext,
  SpeedReadout,
} from "../../shell/case";
import type { InputFrame } from "../../shell/input";

const cross = (u: Vec3, v: Vec3): Vec3 => [
  u[1] * v[2] - u[2] * v[1],
  u[2] * v[0] - u[0] * v[2],
  u[0] * v[1] - u[1] * v[0],
];
const dot = (u: Vec3, v: Vec3) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
const norm = (u: Vec3): Vec3 => {
  const l = Math.hypot(...u);
  return [u[0] / l, u[1] / l, u[2] / l];
};

/**
 * #9: closed Nil and Sol manifolds, ray-marched. One ball with three coloured arms (along e1,
 * e2, e3 at its centre) sits in a box that the lattice glues into a closed space; every other
 * ball is the same one seen along another geodesic.
 */
export class ThurstonCase implements Case {
  readonly knobs: readonly KnobDef[] = [
    {
      kind: "select",
      key: "geom",
      hint: "Nil twists sideways motion; Sol stretches one direction and squeezes another.",
      primary: true,
      label: "Geometry",
      options: { "Nil (Heisenberg)": "nil", Sol: "sol" },
      default: "nil",
      presets: {
        nil: { cell: 2, ball: 0.22, arm: 0.5, fog: 0.25 },
        sol: { cell: 1.5, ball: 0.16, arm: 0.35, fog: 0.3 },
      },
    },
    {
      kind: "number",
      key: "cell",
      hint: "Size of the box whose faces are glued into a closed manifold.",
      label: "Cell size",
      min: 0.8,
      max: 4,
      step: 0.05,
      default: 2,
    },
    {
      kind: "number",
      key: "ball",
      label: "Ball radius",
      min: 0.05,
      max: 0.5,
      step: 0.01,
      default: 0.22,
    },
    {
      kind: "boolean",
      key: "arms",
      hint: "The red, green and blue arms point along the three frame directions e1, e2 and e3.",
      label: "Arms (e1 red, e2 green, e3 blue)",
      default: true,
    },
    {
      kind: "number",
      key: "arm",
      label: "Arm length",
      min: 0.1,
      max: 1.5,
      step: 0.05,
      default: 0.5,
      visible: (v) => v.arms === true,
    },
    {
      kind: "boolean",
      key: "tint",
      hint: "Give each copy its own colour, so you can tell them apart.",
      label: "Tint each copy",
      default: true,
    },
    { kind: "number", key: "fog", label: "Fog", min: 0, max: 1, step: 0.01, default: 0.25 },
    flySpeedKnob("Speed", { min: 0.1, max: 5, step: 0.1, default: 1 }),
    {
      kind: "number",
      key: "steps",
      hint: "Most ray-march steps per pixel. More reaches further copies but is slower.",
      folder: "Quality",
      label: "March steps",
      min: 50,
      max: 1500,
      step: 10,
      default: 400,
    },
    {
      kind: "number",
      key: "maxStep",
      hint: "Longest single step a ray may take. Smaller is more accurate but slower.",
      folder: "Quality",
      label: "Longest step",
      min: 0.02,
      max: 0.4,
      step: 0.01,
      default: 0.1,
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
      default: 0.5,
    },
    {
      kind: "number",
      key: "exposure",
      folder: "Quality",
      label: "Exposure",
      min: 0.2,
      max: 4,
      step: 0.1,
      default: 1.2,
    },
    ...STATIC_BOOST_KNOBS,
  ];
  readonly about: About = {
    title: "Nil and Sol",
    summary:
      "Two of Thurston's eight geometries, and neither looks the same in every direction. In Nil, moving sideways twists you; in Sol, space stretches along one axis and squeezes along another. Each is shown as a closed manifold, so one ball with three coloured arms appears again and again along different geodesics.",
    tryThis: [
      "Fly sideways in Nil and watch the view twist.",
      "Switch to Sol and compare the red and green directions.",
      "Turn on Tint each copy to tell the copies apart.",
    ],
  };

  controls(): ControlSet {
    return FLY;
  }

  private gpu?: Gpu;
  private pipeline?: GPURenderPipeline;
  private uniforms?: GPUBuffer;
  private bindGroup?: GPUBindGroup;
  private readonly data = new Float32Array(44);
  private blackbody?: GPUBuffer;
  private k: KnobValues = {};
  private p: Vec3 = [0, 0, 0];
  /** Camera right, up, back in frame components. */
  private axes: [Vec3, Vec3, Vec3] = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  private geomKey = "";
  private time = 0;

  async init(ctx: CaseContext): Promise<void> {
    const gpu = ctx.gpu;
    this.gpu = gpu;
    const device = gpu.device;
    const module = device.createShaderModule({ label: "thurston", code: marchShader });
    this.pipeline = await device.createRenderPipelineAsync({
      label: "thurston",
      layout: "auto",
      vertex: { module, entryPoint: "vs" },
      fragment: { module, entryPoint: "fs", targets: [{ format: gpu.format }] },
      primitive: { topology: "triangle-list" },
    });
    this.uniforms = device.createBuffer({
      size: this.data.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    const lut = blackbodyTable();
    this.blackbody = device.createBuffer({
      size: lut.byteLength,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(this.blackbody, 0, lut);
    this.bindGroup = device.createBindGroup({
      layout: this.pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniforms } },
        { binding: 1, resource: { buffer: this.blackbody } },
      ],
    });
  }

  private geom(): Geom {
    return this.k.geom === "sol" ? "sol" : "nil";
  }

  private lattice(): Lattice {
    const s = this.k.cell as number;
    return this.geom() === "nil" ? nilLattice(s) : solLattice(s);
  }

  /** Off to one side of the ball and a little above it, looking at it. */
  reset(): void {
    const c = 0.3 * (this.k.cell as number);
    this.p = [c, -c, 0.4 * (this.k.ball as number)];
    // Near the origin the frame is close to the coordinate axes, so this points at the ball.
    const back = norm(this.p);
    const up = norm(cross(back, cross([0, 0, 1], back)));
    this.axes = [cross(up, back), up, back];
    this.velocity = [0, 0, 0];
  }

  benchmark(): void {
    this.reset();
  }

  private velocity = [0, 0, 0];
  private readonly sim = new FixedStep(1 / 60);

  readonly poseVersion = 1;

  getPose(): string {
    return encodeNumbers([...this.p, ...this.axes.flat()]);
  }

  setPose(pose: string): boolean {
    const xs = decodeNumbers(pose, 12);
    if (!xs) return false;
    const v = (i: number): Vec3 => [xs[i], xs[i + 1], xs[i + 2]];
    const b = norm(v(9));
    const u0 = v(6);
    const u = norm([
      u0[0] - dot(u0, b) * b[0],
      u0[1] - dot(u0, b) * b[1],
      u0[2] - dot(u0, b) * b[2],
    ]);
    const axes: [Vec3, Vec3, Vec3] = [cross(u, b), u, b];
    if (!axes.flat().every(Number.isFinite)) return false;
    this.p = wrap(this.lattice(), v(0)).p;
    this.axes = axes;
    return true;
  }

  private readonly reached: string[] = [];
  private solCells = 0;

  achieved(): string[] {
    return this.reached.splice(0);
  }

  private crossedCell(): void {
    this.reached.push("cell");
    if (this.k.geom === "sol" && ++this.solCells === 3) this.reached.push("sol");
  }

  status(): string {
    return this.geom() === "nil" ? "Nil" : "Sol";
  }

  speed(): SpeedReadout {
    return travelReadout(Math.hypot(...this.velocity), this.k, { unit: "units/s" });
  }

  update(dt: number, input: InputFrame, k: KnobValues): void {
    this.k = k;
    const key = `${k.geom}|${k.cell}`;
    if (key !== this.geomKey) {
      this.geomKey = key;
      this.reset();
      this.solCells = 0;
    }
    this.time += dt;
    this.axes = lookAxes(this.axes, input.look);
    const target = flyTarget(input, (k.speed as number) * 0.6);
    this.sim.advance(dt, (h) => {
      easeVelocity(this.velocity, target, h);
      const v = inAxes(this.axes, this.velocity);
      const len = Math.hypot(...v);
      if (len < 1e-4) return;
      const out = travel(this.geom(), { p: this.p, t: norm(v), vs: this.axes }, len * h);
      const w = wrap(this.lattice(), out.p);
      this.p = w.p;
      if (w.word.some((n) => n !== 0)) this.crossedCell();
      // Parallel transport keeps the frame orthonormal; Gram–Schmidt mops up rounding.
      const nb = norm(out.vs[2]);
      const nu0 = out.vs[1];
      const nu = norm([
        nu0[0] - dot(nu0, nb) * nb[0],
        nu0[1] - dot(nu0, nb) * nb[1],
        nu0[2] - dot(nu0, nb) * nb[2],
      ]);
      this.axes = [cross(nu, nb), nu, nb];
    });
  }

  render(encoder: GPUCommandEncoder, target: RenderTarget): void {
    if (!this.pipeline) return;
    const k = this.k;
    const boost = boostOf(k);
    const lat = this.lattice();
    const d = this.data;
    const fy = 1 / Math.tan(((k.fov as number) * Math.PI) / 360);
    const fx = (fy * target.height) / target.width;
    d.set([...this.p, this.geom() === "nil" ? 0 : 1], 0);
    for (let i = 0; i < 3; i++) d.set([...this.axes[i], 0], 4 + 4 * i);
    d.set([fx, fy, 2 / (fy * target.height), this.time], 16);
    d.set([lat.basis[0][0], lat.basis[0][1], lat.basis[1][0], lat.basis[1][1]], 20);
    d.set([lat.inv[0][0], lat.inv[0][1], lat.inv[1][0], lat.inv[1][1]], 24);
    d.set([lat.height, k.ball as number, k.arm as number, k.arms ? 1 : 0], 28);
    d.set([k.steps as number, k.maxStep as number, k.fog as number, 0.002], 32);
    d.set([k.exposure as number, k.tint ? 1 : 0, boost?.doppler ? 1 : 0, 0], 36);
    d.set([...(boost?.u ?? [0, 0, 0]), boost?.gamma ?? 1], 40);
    this.gpu!.device.queue.writeBuffer(this.uniforms!, 0, d);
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
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, this.bindGroup!);
    pass.draw(3);
    pass.end();
  }

  dispose(): void {
    this.uniforms?.destroy();
    this.blackbody?.destroy();
  }
}
