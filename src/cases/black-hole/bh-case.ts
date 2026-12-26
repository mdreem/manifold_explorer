import { FLY_BOOST, lookAxes, orthonormalAxes } from "../../shell/motion";
import { type About, type ControlSet, FLY_LINES } from "../../shell/controls";
import { blackbodyRgb, blackbodyTable } from "../../bh/blackbody";
import {
  type State,
  circularVelocity,
  dot,
  field,
  horizon,
  isco,
  lower,
  metric,
  pageThorneFlux,
  rk4,
  staticVelocity,
  innerHorizon,
  observerSpeed,
  unitMomentum,
  shipTetrad,
  velocity,
} from "../../bh/kerr";
import { kerrShader } from "../../bh/shaders";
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
import { drawBhDiagram } from "./diagram";
import { boostFrame, speedText } from "../../math/boost";
import { effectKnob } from "../effects";
import { boostKnobs } from "../observer-boost";
import { lightSpeedReadout } from "../speed-readout";
import { substeps } from "../../shell/fixed-step";
import { decodeNumbers, encodeNumbers } from "../../shell/url-state";
import type { InputFrame } from "../../shell/input";

/** Longest ship integration step, in seconds of real time. */
const SIM_STEP = 1 / 120;

const DISC_SAMPLES = 256;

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

function luminance(c: readonly number[]): number {
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

/**
 * M4/M5: a ship near a Schwarzschild or Kerr black hole, or a compact star. Every pixel traces
 * its null geodesic back through Kerr–Schild coordinates on the GPU (src/bh/wgsl/kerr.wgsl);
 * the ship's worldline is integrated on the CPU in f64 with the same equations.
 */
export class BlackHoleCase implements Case {
  readonly knobs: readonly KnobDef[] = [
    {
      kind: "number",
      key: "spin",
      hint: "How fast the hole spins, from 0 (Schwarzschild) to nearly 1 (extreme Kerr), in units of its mass M.",
      primary: true,
      marks: [
        { label: "None", value: 0 },
        { label: "Fast", value: 0.9 },
        { label: "Extreme", value: 0.998 },
      ],
      label: "Spin a (M)",
      min: 0,
      max: 0.998,
      step: 0.001,
      default: 0,
      visible: (v) => v.body !== "star",
    },
    {
      kind: "select",
      key: "body",
      basic: true,
      hint: "A black hole, or a compact star whose surface you can see.",
      label: "Centre",
      options: { "Black hole": "hole", "Compact star": "star" },
      default: "hole",
    },
    {
      kind: "number",
      key: "starRadius",
      hint: "Radius of the star in units of M. 2.25 M is the smallest a static star can be (Buchdahl's limit).",
      visible: (v) => v.body === "star",
      label: "Star radius (M, ≥ 2.25 Buchdahl)",
      min: 2.25,
      max: 12,
      step: 0.05,
      default: 3,
    },
    {
      kind: "select",
      key: "motion",
      basic: true,
      hint: "Hover: the ship holds its place with an ideal rocket. Free fall: it coasts on its orbit, and the keys fire thrusters.",
      label: "Ship",
      options: { "Hover (static observer)": "hover", "Free fall + thrust": "fall" },
      default: "hover",
    },
    { kind: "boolean", key: "disc", basic: true, label: "Accretion disc", default: true },
    effectKnob(
      "bending",
      "Light bending",
      "Gravity bends light, so you see the far side of the disc lifted over the hole and a shadow larger than the hole itself. Off lets light go straight on: a flat ring round a black ball the size of the horizon.",
    ),
    effectKnob(
      "shift",
      "Doppler + gravitational shift",
      "Colour and brightness change from the motion of the light's source and of your ship, and from light climbing out of (or falling into) gravity. Off shows every source's own colours.",
    ),
    effectKnob(
      "beaming",
      "Brightness change",
      "Shifted light also gets brighter or fainter, which makes the side of the disc that comes towards you outshine the other. Off keeps the brightness and shifts only the colours.",
      (v) => v.shift === true,
    ),
    effectKnob(
      "discLimb",
      "Limb darkening",
      "Light that leaves the disc straight up comes from deeper, hotter gas than light that leaves at a grazing angle, which is up to 2.5 times fainter. Off sends out the same in all directions.",
      (v) => v.disc === true,
    ),
    {
      kind: "number",
      key: "discIn",
      hint: "Inner edge of the disc, as a multiple of the innermost stable circular orbit (ISCO).",
      visible: (v) => v.disc === true,
      folder: "Disc",
      label: "Inner edge (× ISCO)",
      min: 1,
      max: 4,
      step: 0.05,
      default: 1,
    },
    {
      kind: "number",
      key: "discOut",
      hint: "Outer edge of the disc, in units of M.",
      visible: (v) => v.disc === true,
      folder: "Disc",
      label: "Outer edge (M)",
      min: 8,
      max: 60,
      step: 1,
      default: 20,
    },
    {
      kind: "number",
      key: "discT",
      hint: "Temperature of the hottest part of the disc.",
      visible: (v) => v.disc === true,
      folder: "Disc",
      label: "Peak temperature (K)",
      min: 2000,
      max: 30000,
      step: 100,
      default: 9000,
    },
    {
      kind: "number",
      key: "discGain",
      visible: (v) => v.disc === true,
      folder: "Disc",
      label: "Disc brightness",
      min: 0.05,
      max: 5,
      step: 0.05,
      default: 0.5,
    },
    {
      kind: "select",
      key: "sky",
      label: "Sky",
      options: { Stars: "stars", "Checker grid": "grid" },
      default: "stars",
    },
    {
      kind: "number",
      key: "speed",
      basic: true,
      label: "Hover speed / thrust",
      hint: "Hovering: how fast W, A, S and D shift the ship. Free fall: how hard the thrusters push, not a top speed, so you keep getting faster for as long as you hold a key, ever closer to light speed but never there. Holding Shift makes it 4 times more.",
      min: 0.1,
      max: 10,
      step: 0.1,
      default: 1,
    },
    {
      kind: "number",
      key: "timeScale",
      hint: "How fast your clock runs: units of M of proper time per real second.",
      visible: (v) => v.motion === "fall",
      label: "Proper time (M per second)",
      min: 0.5,
      max: 40,
      step: 0.5,
      default: 6,
    },
    {
      kind: "number",
      key: "steps",
      hint: "Most integration steps per light ray. More is slower but sharper near the shadow.",
      folder: "Quality",
      label: "Step budget",
      min: 50,
      max: 2000,
      step: 10,
      default: 500,
    },
    {
      kind: "number",
      key: "stepScale",
      hint: "Step length as a fraction of the distance from the centre (up to 3× that far out, where gravity is weak). Smaller is slower and more accurate.",
      folder: "Quality",
      label: "Step size (× r)",
      min: 0.01,
      max: 0.2,
      step: 0.005,
      default: 0.14,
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
      key: "fov",
      folder: "Quality",
      label: "Field of view (°)",
      min: 30,
      max: 120,
      step: 1,
      default: 70,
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
    ...boostKnobs(
      {
        "Where you look": "view",
        "Towards the centre": "centre",
        "To your right": "right",
      },
      "It adds to the speed your ship already has in free fall, by the relativistic rule, so the sum stays below light speed (moving while hovering adds none).",
    ),
    { kind: "button", key: "orbit", label: "Circular orbit here" },
  ];
  readonly about: About = {
    title: "Black hole / compact star",
    summary:
      "A ship near a Schwarzschild or spinning Kerr black hole, or a compact star, with a thin accretion disc. Every pixel follows a light ray bent by gravity, so you see the far side of the disc lifted over the hole, a black shadow of radius √27 M ≈ 5.2 M, and the side of the disc moving towards you brighter and bluer.",
    tryThis: [
      "Set Ship to free fall and press Circular orbit here.",
      "Turn up Spin a and watch the shadow flatten on one side.",
      "Switch the centre to a compact star: light still bends, but there is no horizon.",
      "Under Effects, switch Light bending off and on: this is how much of the picture gravity makes.",
      "Switch Limb darkening off and on: light bending makes you see the disc's near parts at another angle than its far parts, so it dims them differently.",
      "Open the map (M) to see your orbit from above.",
      "Fly at the hole until hovering gives out, then fall through the horizon and look down: a black disc ringed with blue light; above you the sky dims to red.",
      "Under Observer boost, dive towards the centre at 0.9 c: the shadow shrinks to a quarter of its size and the sky ahead turns blue. At −0.9 c it swells and everything reddens and fades.",
    ],
  };

  controls(): ControlSet {
    const fall = this.k.motion === "fall" || this.falling;
    return {
      mode: "ship",
      lines: [
        { actions: ["forward", "left", "back", "right"], label: fall ? "fire thrusters" : "move" },
        { actions: ["up", "down"], label: fall ? "thrust up / down" : "up / down" },
        ...FLY_LINES.slice(2),
      ],
    };
  }

  private gpu?: Gpu;
  private pipeline?: GPURenderPipeline;
  private pipelineA0?: GPURenderPipeline;
  private uniforms?: GPUBuffer;
  private discBuffer?: GPUBuffer;
  private lutBuffer?: GPUBuffer;
  private bindGroup?: GPUBindGroup;
  private bindGroupA0?: GPUBindGroup;
  private readonly data = new Float32Array(48);
  private k: KnobValues = {};
  private state!: State;
  /** Ship axes as coordinate 3-vectors (right, up, back), Gram–Schmidt'ed each frame. */
  private axes: [Vec3, Vec3, Vec3] = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  private discKey = "";
  private time = 0;
  private started = false;
  /** Set by the orbit button: free fall regardless of the Ship knob, until that knob changes. */
  private falling = false;

  async init(ctx: CaseContext): Promise<void> {
    const gpu = ctx.gpu;
    this.gpu = gpu;
    const device = gpu.device;
    const module = device.createShaderModule({ label: "kerr", code: kerrShader });
    // Two specialisations of one shader: a = 0 folds the Kerr field down to Schwarzschild's at
    // compile time. Both draw straight into the single-sampled target: every pixel is one ray,
    // so MSAA would only store the same colour four times.
    const make = (schwarzschild: boolean) =>
      device.createRenderPipelineAsync({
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
    [this.pipeline, this.pipelineA0] = await Promise.all([make(false), make(true)]);
    this.uniforms = device.createBuffer({
      size: this.data.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    const lut = blackbodyTable();
    this.lutBuffer = device.createBuffer({
      size: lut.byteLength,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(this.lutBuffer, 0, lut);
    this.discBuffer = device.createBuffer({
      size: DISC_SAMPLES * 4,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    const group = (pipeline: GPURenderPipeline) =>
      device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.uniforms! } },
          { binding: 1, resource: { buffer: this.lutBuffer! } },
          { binding: 2, resource: { buffer: this.discBuffer! } },
        ],
      });
    this.bindGroup = group(this.pipeline);
    this.bindGroupA0 = group(this.pipelineA0);
  }

  private spin(): number {
    return this.k.body === "star" ? 0 : (this.k.spin as number);
  }

  /** Inner and outer disc radii (M). */
  private discRadii(): [number, number] {
    const a = this.spin();
    const rin = isco(a) * (this.k.discIn as number);
    let rin2 = rin;
    if (this.k.body === "star") rin2 = Math.max(rin, (this.k.starRadius as number) + 0.01);
    return [rin2, Math.max(rin2 + 0.5, this.k.discOut as number)];
  }

  /** Disc temperature table: Page–Thorne T ∝ F^¼, scaled so its peak is the knob's value. */
  private writeDisc(): void {
    const a = this.spin();
    const [rin, rout] = this.discRadii();
    let peak = 0;
    for (let r = isco(a) * 1.0001; r < isco(a) * 6; r += 0.01)
      peak = Math.max(peak, pageThorneFlux(a, r));
    const t = new Float32Array(DISC_SAMPLES);
    for (let i = 0; i < DISC_SAMPLES; i++) {
      const r = rin + ((rout - rin) * i) / (DISC_SAMPLES - 1);
      const f = pageThorneFlux(a, r) / peak;
      t[i] = (this.k.discT as number) * Math.pow(Math.max(f, 0), 0.25);
    }
    this.gpu!.device.queue.writeBuffer(this.discBuffer!, 0, t);
  }

  /** Start 30 M out, 8° above the disc plane, at rest, looking at the hole. */
  reset(): void {
    const a = this.spin();
    const r0 = 30;
    const incl = (82 * Math.PI) / 180;
    const pos: Vec3 = [-r0 * Math.sin(incl), 0, r0 * Math.cos(incl)];
    const back = norm(pos);
    const up = norm(cross(back, cross([0, 0, 1], back)));
    const right = cross(up, back);
    this.axes = [right, up, back];
    this.setVelocity(pos, staticVelocity(a, ...pos));
    this.trail = [];
  }

  private setVelocity(pos: Vec3, u: Float64Array): void {
    const a = this.spin();
    const p = lower(metric(a, ...pos), u);
    this.state = Float64Array.of(0, pos[0], pos[1], pos[2], p[0], p[1], p[2], p[3]);
  }

  private position(): Vec3 {
    return [this.state[1], this.state[2], this.state[3]];
  }

  /** Free fall stops here: just outside the inner horizon, or near r = 0 without spin. */
  private innerLimit(): number {
    return Math.max(innerHorizon(this.spin()) * 1.05, 0.15);
  }

  /** A circular orbit through the current position, about the axis normal to it and `right`. */
  private orbitHere(): void {
    const a = this.spin();
    const pos = this.position();
    // Rotate the problem so the orbit plane is the equator: build the circular velocity there.
    const n = norm(pos);
    const axis = norm(cross(n, this.axes[1]));
    const r = Math.hypot(...pos);
    const u0 = circularVelocity(a, r, 0);
    // u0 = (u^t, 0, v, 0) at (r, 0, 0): carry v along the tangent t = axis × n.
    const t = cross(axis, n);
    const v = u0[2];
    const u = Float64Array.of(u0[0], v * t[0], v * t[1], v * t[2]);
    // Renormalise in the true metric here (exact only in the equatorial plane of a spinning hole).
    const g = metric(a, ...pos);
    let s = 0;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) s += g[4 * i + j] * u[i] * u[j];
    this.setVelocity(
      pos,
      u.map((c) => c / Math.sqrt(-s)),
    );
    this.falling = true;
  }

  benchmark(): void {
    this.reset();
  }

  readonly mapOnStart = true;
  private readonly news: string[] = [];

  status(): string {
    if (!this.state) return "";
    const a = this.spin();
    const r = field(a, ...this.position()).r;
    const moving = this.k.motion === "fall" || this.falling ? "free fall" : "hovering";
    const inside = this.k.body !== "star" && r < horizon(a) ? " · inside the horizon" : "";
    return `r = ${r.toFixed(2)} M · ${moving}${inside}`;
  }

  /** Coordinate speed (M per second) at which the keys shift a hovering ship. */
  private shifting = 0;

  speed(): SpeedReadout | undefined {
    if (!this.state) return undefined;
    // As a local observer measures it: the ship's own motion and the boost together.
    const a = this.spin();
    const s = observerSpeed(a, this.state, this.cameraFrame()[0]);
    const falling = this.k.motion === "fall" || this.falling;
    const own = falling
      ? speedText(observerSpeed(a, this.state, this.frame()[0]).gamma)
      : "hovering";
    return lightSpeedReadout({
      gamma: s.gamma,
      own,
      boost: (this.k.beta as number) ?? 0,
      more: [
        ["Measured by", s.reference === "static" ? "hovering observer" : "Kerr–Schild frame"],
        // Shifting the hovering point is no motion through spacetime, so it is not in the sum.
        ...(this.shifting ? [["Ship shifts by", `${this.shifting.toFixed(1)} M/s`] as const] : []),
      ],
    });
  }

  private readonly reached: string[] = [];
  private wasClose = false;

  achieved(): string[] {
    // Hovering closer than 4 M (edge-triggered: once per approach).
    if (this.state) {
      const close =
        !(this.k.motion === "fall" || this.falling) && field(this.spin(), ...this.position()).r < 4;
      if (close && !this.wasClose) this.reached.push("close");
      this.wasClose = close;
    }
    return this.reached.splice(0);
  }

  events(): string[] {
    return this.news.splice(0);
  }

  readonly poseVersion = 1;

  getPose(): string {
    return encodeNumbers([...this.state, ...this.axes.flat(), this.falling ? 1 : 0]);
  }

  setPose(pose: string): boolean {
    const xs = decodeNumbers(pose, 18);
    if (!xs) return false;
    // Right follows from up and back.
    const axes = orthonormalAxes(xs.slice(11, 14) as Vec3, xs.slice(14, 17) as Vec3);
    if (!axes.flat().every(Number.isFinite)) return false;
    // Inside a star, at the inner horizon or (hovering) at the horizon, a pose cannot be flown
    // from; free fall may start inside the horizon.
    const a = this.spin();
    const r = field(a, xs[1], xs[2], xs[3]).r;
    if (this.k.body === "star") {
      if (!(r > (this.k.starRadius as number) * 1.05)) return false;
    } else if (!(r > this.innerLimit()) || (xs[17] !== 1 && !(r > horizon(a) * 1.05))) return false;
    // Links are rounded, and older ones may carry a drifted 4-velocity.
    this.state = unitMomentum(a, Float64Array.from(xs.slice(0, 8)));
    this.axes = axes;
    this.falling = xs[17] === 1;
    return true;
  }

  onButton(key: string): void {
    if (key === "orbit") {
      this.orbitHere();
      this.reached.push("orbit");
    }
  }

  update(dt: number, input: InputFrame, k: KnobValues): void {
    const spinChanged = this.started && (k.spin !== this.k.spin || k.body !== this.k.body);
    if (k.motion !== this.k.motion) this.falling = false;
    this.k = k;
    if (!this.started || spinChanged) {
      this.started = true;
      this.reset();
    }
    const key = ["spin", "body", "starRadius", "discIn", "discOut", "discT"]
      .map((x) => k[x])
      .join("|");
    if (key !== this.discKey) {
      this.discKey = key;
      this.writeDisc();
    }
    this.time += dt;
    this.trailClock += dt;
    if (this.trailClock > 0.1 && this.state) {
      this.trailClock = 0;
      this.trail.push(this.position());
      if (this.trail.length > 400) this.trail.shift();
    }
    // Look: rotate the axes about each other.
    this.axes = lookAxes(this.axes, input.look);

    const a = this.spin();
    const boost = input.boost ? FLY_BOOST : 1;
    const speed = (k.speed as number) * boost;
    const [mr, mu, mf] = input.move;
    this.shifting = 0;
    const rh = k.body === "star" ? (k.starRadius as number) : horizon(a);
    if (k.motion === "fall" || this.falling) {
      const wasInside = k.body !== "star" && field(a, ...this.position()).r < rh;
      // Inside the horizon the fall to the centre takes at most π M of proper time: slow the
      // clock (to 0.15 M per second at most) so there is time to look around.
      const tau = wasInside ? Math.min(k.timeScale as number, 0.15) : (k.timeScale as number);
      // Exactly dt per frame: with a fixed 1/120 s step the ship lags the frame by up to one
      // step, and on a fast orbit (r = 4 M turns the view ~90°/s) uneven frames then judder.
      substeps(dt, SIM_STEP, (h) => {
        const e = this.frame();
        // Thrust: proper acceleration along the ship's axes (0.02 M⁻¹ per unit of the knob).
        const acc = [0, 1, 2, 3].map(
          (i) => 0.02 * speed * (mr * e[1][i] + mu * e[2][i] - mf * e[3][i]),
        );
        const g = metric(a, this.state[1], this.state[2], this.state[3]);
        const accLow = lower(g, acc);
        const next = rk4(a, this.state, h * tau, (_s, out) => {
          for (let i = 0; i < 4; i++) out[4 + i] += accLow[i];
        });
        this.state = unitMomentum(a, next);
      });
      const rNow = field(a, ...this.position()).r;
      if (k.body === "star") {
        if (rNow < rh * 1.02) {
          this.news.push("You hit the star's surface. Back to the start.");
          this.reset();
        }
      } else if (!wasInside && rNow < rh) {
        this.reached.push("horizon");
        this.news.push(
          "You crossed the horizon. Nothing gets back out, but light from outside still falls in after you: look around. Your clock now runs slower so the last moments last.",
        );
      } else if (!(rNow > this.innerLimit()) || !this.state.every(Number.isFinite)) {
        this.news.push(
          a > 0.01
            ? "You reached the inner horizon, where the classical picture stops being predictable. Back to the start."
            : "You reached the singularity at r = 0. Back to the start.",
        );
        this.reset();
      }
    } else {
      // Hover: move the static observer directly (slowly, ignoring the motion's own aberration).
      const e = this.axes;
      const step = 0.5 * speed * dt;
      this.shifting = 0.5 * speed * Math.hypot(mr, mu, mf);
      let pos = this.position();
      pos = [0, 1, 2].map(
        (i) => pos[i] + step * (mr * e[0][i] + mu * e[1][i] - mf * e[2][i]),
      ) as Vec3;
      // Moving here only shifts the hovering point: the ship stays at rest, so the view gets no
      // aberration from it (use free fall + thrust, or the boost, for that). The static
      // observer exists only outside the ergosphere (f < 1); keep a margin, and past it let go.
      const fl = field(a, ...pos);
      if (fl.f < 0.92 && fl.r > rh * 1.05) this.setVelocity(pos, staticVelocity(a, ...pos));
      else if (k.body !== "star") {
        this.setVelocity(this.position(), staticVelocity(a, ...this.position()));
        this.falling = true;
        this.news.push(
          "No rocket can hover any closer: you are falling freely now. Keep going to cross the horizon.",
        );
      }
    }
  }

  private trail: Vec3[] = [];
  private trailClock = 0;

  diagram(d: DiagramContext): void {
    if (!this.state) return;
    const [rin, rout] = this.discRadii();
    drawBhDiagram(d, {
      a: this.spin(),
      state: this.state,
      forward: this.axes[2].map((c) => -c) as Vec3,
      falling: this.k.motion === "fall" || this.falling,
      trail: this.trail,
      disc: this.k.disc as boolean,
      discIn: rin,
      discOut: rout,
      star: this.k.body === "star" ? (this.k.starRadius as number) : 0,
    });
  }

  /** Orthonormal tetrad of the ship: 4-velocity, right, up, back. */
  private frame(): Float64Array[] {
    const a = this.spin();
    const u = velocity(a, this.state);
    // velocity() returns dx/dλ for p with H = −½: the 4-velocity.
    return shipTetrad(a, this.state.slice(0, 4), u, this.axes);
  }

  /**
   * The camera's tetrad: the ship's, boosted by the Observer boost knobs. Thrust and the
   * worldline keep using the ship's own frame.
   */
  private cameraFrame(): Float64Array[] {
    const e = this.frame();
    const beta = (this.k.beta as number) ?? 0;
    if (!beta) return e;
    let dir = [0, 0, -1]; // forward = −back
    if (this.k.boostDir === "right") dir = [1, 0, 0];
    if (this.k.boostDir === "centre") {
      // The coordinate vector towards the centre, seen in the ship's frame: its components
      // along the spatial axes (the part along e₀ drops out).
      const a = this.spin();
      const g = metric(a, this.state[1], this.state[2], this.state[3]);
      const v = Float64Array.of(0, -this.state[1], -this.state[2], -this.state[3]);
      dir = [1, 2, 3].map((i) => dot(g, v, e[i]));
    }
    return boostFrame(e, dir, beta);
  }

  render(encoder: GPUCommandEncoder, target: RenderTarget): void {
    if (!this.pipeline || !this.state) return;
    const k = this.k;
    const a = this.spin();
    const e = this.cameraFrame();
    const ship = this.frame()[0];
    const d = this.data;
    const fy = 1 / Math.tan(((k.fov as number) * Math.PI) / 360);
    const fx = (fy * target.height) / target.width;
    const [rin, rout] = this.discRadii();
    const discT = k.discT as number;
    d.set([this.state[1], this.state[2], this.state[3], a], 0);
    for (let i = 0; i < 4; i++) d.set(Array.from(e[i]), 4 + 4 * i);
    d.set([fx, fy, 2 / (fy * target.height), this.time], 20);
    d.set([rin, rout, k.disc ? (k.discLimb ? 2 : 1) : 0, DISC_SAMPLES], 24);
    const star = k.body === "star";
    d.set([horizon(a), star ? (k.starRadius as number) : 0, 6500, k.exposure as number], 28);
    const rCam = Math.hypot(this.state[1], this.state[2], this.state[3]);
    d.set(
      [
        k.steps as number,
        k.stepScale as number,
        // Escape radius: rays heading out past it keep their direction to well under a pixel,
        // and the disc is behind them.
        Math.max(60, 1.5 * rCam, k.disc ? 1.02 * rout : 0),
        k.sky === "grid" ? 1 : 0,
      ],
      32,
    );
    d.set(
      [
        k.shift ? 1 : 0,
        (k.discGain as number) / luminance(blackbodyRgb(discT)),
        0.8 / luminance(blackbodyRgb(6500)),
        1,
      ],
      36,
    );
    d.set(Array.from(ship), 40);
    d.set([k.bending ? 1 : 0, k.beaming ? 1 : 0], 44);
    this.gpu!.device.queue.writeBuffer(this.uniforms!, 0, d);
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
    const a0 = a === 0;
    pass.setPipeline(a0 ? this.pipelineA0! : this.pipeline);
    pass.setBindGroup(0, a0 ? this.bindGroupA0! : this.bindGroup!);
    pass.draw(3);
    pass.end();
  }

  dispose(): void {
    this.uniforms?.destroy();
    this.discBuffer?.destroy();
    this.lutBuffer?.destroy();
  }
}
