import {
  type State,
  dot,
  field,
  horizon,
  innerHorizon,
  lower,
  metric,
  observerSpeed,
  rk4,
  sameVelocity,
  shipTetrad,
  sphericalVelocity,
  staticVelocity,
  unitMomentum,
  velocity,
} from "../../bh/kerr";
import { boostFrame, speedText } from "../../math/boost";
import type { SpeedReadout } from "../../shell/case";
import { type ControlSet, FLY_LINES } from "../../shell/controls";
import type { InputFrame } from "../../shell/input";
import { defaultsOf } from "../../shell/knobs";
import {
  type Axes,
  FLY_BOOST,
  type Vec3,
  cross3,
  inAxes,
  lookAxes,
  norm3,
  parseAxes,
} from "../../shell/motion";
import type { Simulation } from "../../shell/split-world";
import { decodeNumbers, encodeNumbers } from "../../shell/url-state";
import { lightSpeedReadout } from "../speed-readout";
import { BH_KNOBS, type BhKnobs } from "./knobs";
import { flowBrightness, flowOn, spinOf } from "./parts";

/** Longest ship integration step, in seconds of real time. */
const SIM_STEP = 1 / 120;
/** In one such step the ship moves about this share of its distance from the centre at most. */
const SHORT = 0.03;
/** The start: this far out (M), and this far from the axis of the spin. */
const START = { r: 30, theta: (82 * Math.PI) / 180 } as const;
/** Proper acceleration (M⁻¹) per unit of the speed knob. */
const THRUST = 0.02;
/** Speed (M per second) at which a hovering ship is shifted, per unit of the speed knob. */
const SHIFT = 0.5;
/** Inside the horizon your clock runs at most this fast (M per second). */
const SLOW = 0.15;
/** The trail on the map: a point every so many seconds, and how many. */
const TRAIL = { every: 0.1, most: 400 } as const;

/** Two digits of a number that may be tiny or huge. */
const roundText = (x: number): string =>
  Number(x.toPrecision(2)).toLocaleString("en", { maximumSignificantDigits: 2 });

/** The ship: its worldline, where it looks and what becomes of it. */
export class BhSim implements Simulation<BhKnobs> {
  k: BhKnobs = defaultsOf(BH_KNOBS);

  private _state!: State;
  /** Ship axes as coordinate 3-vectors (right, up, back), Gram–Schmidt'ed each frame. */
  private axes!: Axes;
  /** Free fall regardless of the Ship knob, until that knob changes. */
  private letGo = false;
  /** Coordinate speed (M per second) at which the keys shift a hovering ship. */
  private shifting = 0;
  private _time = 0;
  private _trail: Vec3[] = [];
  private trailClock = 0;
  private wasClose = false;
  private readonly news: string[] = [];
  private readonly reached: string[] = [];

  constructor() {
    this.reset();
  }

  /** Position and momentum: t, x, y, z and their covariant momenta. */
  get state(): State {
    return this._state;
  }
  /** How much time has passed far away since the start (M): the clock of what moves by itself. */
  get time(): number {
    return this._time;
  }
  /** Where the ship has been. */
  get trail(): readonly Vec3[] {
    return this._trail;
  }
  /** The ship falls freely; otherwise its rocket holds it in place. */
  get falling(): boolean {
    return this.k.motion === "fall" || this.letGo;
  }
  /** Where the ship looks (a coordinate direction). */
  get forward(): Vec3 {
    return this.axes[2].map((c) => -c) as Vec3;
  }

  controls(): ControlSet {
    const fall = this.falling;
    return {
      mode: "ship",
      lines: [
        { actions: ["forward", "left", "back", "right"], label: fall ? "fire thrusters" : "move" },
        { actions: ["up", "down"], label: fall ? "thrust up / down" : "up / down" },
        ...FLY_LINES.slice(2),
      ],
    };
  }

  /** At rest above the disc plane, looking at the hole. */
  reset(): void {
    const { r, theta } = START;
    const pos: Vec3 = [-r * Math.sin(theta), 0, r * Math.cos(theta)];
    const back = norm3(pos);
    const up = norm3(cross3(back, cross3([0, 0, 1], back)));
    this.axes = [cross3(up, back), up, back];
    this.hoverAt(pos);
    this._trail = [];
  }

  benchmark(): void {
    this.reset();
  }

  readonly poseVersion = 1;

  getPose(): string {
    return encodeNumbers([...this._state, ...this.axes.flat(), this.letGo ? 1 : 0]);
  }

  setPose(pose: string): boolean {
    const xs = decodeNumbers(pose, 18);
    if (!xs) return false;
    // Right follows from up and back.
    const axes = parseAxes(xs.slice(11, 14), xs.slice(14, 17));
    if (!axes) return false;
    // Inside a star, at the inner horizon or (hovering) at the horizon, a pose cannot be flown
    // from; free fall may start inside the horizon.
    const a = spinOf(this.k);
    const place: Vec3 = [xs[1], xs[2], xs[3]];
    const letGo = xs[17] === 1;
    const hovering = this.k.motion !== "fall" && !letGo;
    if (!(field(a, ...place).r > this.lowest())) return false;
    if (hovering && this.k.body !== "star" && !this.canHover(place)) return false;
    // Links are rounded, and older ones may carry a drifted 4-velocity.
    this._state = unitMomentum(a, Float64Array.from(xs.slice(0, 8)));
    this.axes = axes;
    this.letGo = letGo;
    return true;
  }

  onButton(key: string): void {
    if (key !== "orbit") return;
    if (this.orbitHere()) this.reached.push("orbit");
    else this.news.push("No orbit holds its distance this close: even light falls in or escapes.");
  }

  update(dt: number, input: InputFrame, k: BhKnobs): void {
    const before = this.k;
    this.k = k;
    if (k.motion !== before.motion) this.letGo = false;
    if (k.spin !== before.spin || k.body !== before.body || k.starRadius !== before.starRadius)
      this.recentre(spinOf(before));
    this.leaveTrail(dt);
    this.axes = lookAxes(this.axes, input.look);
    this.shifting = 0;
    if (this.falling) this.fall(dt, input);
    else this.hover(dt, input);
  }

  status(): string {
    const { r, inside } = this.whereabouts();
    const how = this.falling ? "free fall" : "hovering";
    const where = `r = ${r.toFixed(2)} M · ${how}${inside ? " · inside the horizon" : ""}`;
    if (!flowOn(this.k)) return where;
    // The picture is exposed for the gas, so only this says how bright it is.
    return `${where} · gas ${roundText(flowBrightness(this.k).suns)} × as bright as the Sun's surface`;
  }

  speed(): SpeedReadout {
    // As a local observer measures it: the ship's own motion and the boost together.
    const a = spinOf(this.k);
    const s = observerSpeed(a, this._state, this.cameraFrame()[0]);
    const own = this.falling
      ? speedText(observerSpeed(a, this._state, this.frame()[0]).gamma)
      : "hovering";
    return lightSpeedReadout({
      gamma: s.gamma,
      own,
      boost: this.k.beta,
      more: [
        ["Measured by", s.reference === "static" ? "hovering observer" : "Kerr–Schild frame"],
        // Shifting the hovering point is no motion through spacetime, so it is not in the sum.
        ...(this.shifting ? [["Ship shifts by", `${this.shifting.toFixed(1)} M/s`] as const] : []),
      ],
    });
  }

  achieved(): string[] {
    // Hovering closer than 4 M (edge-triggered: once per approach).
    const close = !this.falling && this.whereabouts().r < 4;
    if (close && !this.wasClose) this.reached.push("close");
    this.wasClose = close;
    return this.reached.splice(0);
  }

  events(): string[] {
    return this.news.splice(0);
  }

  /** Orthonormal tetrad of the ship: 4-velocity, right, up, back. */
  frame(): Float64Array[] {
    const a = spinOf(this.k);
    // velocity() returns dx/dλ for p with H = −½: the 4-velocity.
    return shipTetrad(a, this._state.slice(0, 4), velocity(a, this._state), this.axes);
  }

  /**
   * The camera's tetrad: the ship's, boosted by the Observer boost knobs. Thrust and the
   * worldline keep using the ship's own frame.
   */
  cameraFrame(): Float64Array[] {
    const e = this.frame();
    const { beta, boostDir } = this.k;
    if (!beta) return e;
    let dir = [0, 0, -1]; // forward = −back
    if (boostDir === "right") dir = [1, 0, 0];
    if (boostDir === "centre") {
      // The coordinate vector towards the centre, seen in the ship's frame: its components
      // along the spatial axes (the part along e₀ drops out).
      const [x, y, z] = this.position();
      const g = metric(spinOf(this.k), x, y, z);
      const v = Float64Array.of(0, -x, -y, -z);
      dir = [1, 2, 3].map((i) => dot(g, v, e[i]));
    }
    return boostFrame(e, dir, beta);
  }

  private position(): Vec3 {
    return [this._state[1], this._state[2], this._state[3]];
  }

  /** The distance from the centre, and whether that is inside a black hole's horizon. */
  private whereabouts(): { r: number; inside: boolean } {
    const a = spinOf(this.k);
    const { r } = field(a, ...this.position());
    return { r, inside: this.k.body !== "star" && r < horizon(a) };
  }

  /** Free fall stops here: just outside the inner horizon, or near r = 0 without spin. */
  private innerLimit(): number {
    return Math.max(innerHorizon(spinOf(this.k)) * 1.05, 0.15);
  }

  private setVelocity(pos: Vec3, u: Float64Array): void {
    const p = lower(metric(spinOf(this.k), ...pos), u);
    this._state = Float64Array.of(0, ...pos, ...p);
  }

  /**
   * The centre changed under the ship. It stays where it is and looks where it looked. The old
   * momentum would mean another velocity here, so a hovering ship is put to rest anew and a falling
   * one gets the momentum of the velocity that it had.
   */
  private recentre(from: number): void {
    const pos = this.position();
    if (!this.falling) {
      const higher = this.lift(pos);
      if (higher) this.hoverAt(higher);
      else this.reset();
    } else if (this.whereabouts().r > this.lowest()) {
      const u = velocity(from, this._state);
      this.setVelocity(pos, sameVelocity(from, spinOf(this.k), pos, u));
    } else {
      this.news.push("The ship can't be where it was round this centre. Back to the start.");
      this.reset();
    }
  }

  /** The ship can be further out than this: what is below is the star or the inner horizon. */
  private lowest(): number {
    return this.k.body === "star" ? this.k.starRadius * 1.05 : this.innerLimit();
  }

  /** The place itself if a ship can hover there, else the next one straight above it. */
  private lift(pos: Vec3): Vec3 | undefined {
    for (let s = 1; s < 100; s *= 1.01) {
      const higher = pos.map((x) => x * s) as Vec3;
      if (this.canHover(higher)) return higher;
    }
  }

  /** A static observer exists only outside the ergosphere (f < 1); this keeps a margin. */
  private canHover(pos: Vec3): boolean {
    const a = spinOf(this.k);
    const surface = this.k.body === "star" ? this.k.starRadius : horizon(a);
    const { f, r } = field(a, ...pos);
    return f < 0.92 && r > surface * 1.05;
  }

  private hoverAt(pos: Vec3): void {
    this.setVelocity(pos, staticVelocity(spinOf(this.k), ...pos));
  }

  /**
   * An orbit of constant r through the current position, heading to the ship's right. False where
   * there is none (inside the light orbit).
   */
  private orbitHere(): boolean {
    const pos = this.position();
    const u = sphericalVelocity(spinOf(this.k), pos, this.axes[0]);
    if (!u) return false;
    this.setVelocity(pos, u);
    this.letGo = true;
    return true;
  }

  private leaveTrail(dt: number): void {
    this.trailClock += dt;
    if (this.trailClock <= TRAIL.every) return;
    this.trailClock = 0;
    this._trail.push(this.position());
    if (this._trail.length > TRAIL.most) this._trail.shift();
  }

  /** Follows the worldline. The keys accelerate the ship along its own axes. */
  private fall(dt: number, input: InputFrame): void {
    const a = spinOf(this.k);
    const [right, up, forward] = input.move;
    const thrust = THRUST * this.k.speed * (input.boost ? FLY_BOOST : 1);
    let { inside } = this.whereabouts();
    let left = dt;
    while (left > 0) {
      const { r } = this.whereabouts();
      // Inside the horizon the fall to the centre takes at most π M of proper time: slow the
      // clock so there is time to look around.
      const pace = inside ? Math.min(this.k.timeScale, SLOW) : this.k.timeScale;
      const e = this.frame();
      const short = (SHORT * r) / Math.max(e[0][0], 1) / pace;
      const h = Math.min(left, SIM_STEP, Math.max(short, SIM_STEP / 500));
      left -= h;
      const acceleration = [0, 1, 2, 3].map(
        (i) => thrust * (right * e[1][i] + up * e[2][i] - forward * e[3][i]),
      );
      const force = lower(metric(a, ...this.position()), acceleration);
      const next = rk4(a, this._state, h * pace, (_s, out) => {
        for (let i = 0; i < 4; i++) out[4 + i] += force[i];
      });
      this._time += next[0] - this._state[0];
      this._state = unitMomentum(a, next);
      if (this.k.body === "star" ? this.landed() : this.ended(inside)) return;
      ({ inside } = this.whereabouts());
    }
  }

  /** Whether the fall ended on the star. */
  private landed(): boolean {
    if (this.whereabouts().r >= this.k.starRadius * 1.02) return false;
    this.news.push("You hit the star's surface. Back to the start.");
    this.reset();
    return true;
  }

  /** Whether the fall ended inside the hole. Tells when the ship crosses the horizon. */
  private ended(wasInside: boolean): boolean {
    const { r, inside } = this.whereabouts();
    if (!wasInside && inside) {
      this.reached.push("horizon");
      this.news.push(
        "You crossed the horizon. Nothing gets back out, but light from outside still falls in after you: look around. Your clock now runs slower so the last moments last.",
      );
    }
    if (r > this.innerLimit() && this._state.every(Number.isFinite)) return false;
    this.news.push(
      spinOf(this.k) > 0.01
        ? "You reached the inner horizon, where the classical picture stops being predictable. Back to the start."
        : "You reached the singularity at r = 0. Back to the start.",
    );
    this.reset();
    return true;
  }

  /**
   * Shifts the hovering point. The ship stays at rest, so the view gets no aberration from it
   * (use free fall and thrust, or the boost, for that).
   */
  private hover(dt: number, input: InputFrame): void {
    this._time += dt * this.k.timeScale * this.frame()[0][0];
    const speed = SHIFT * this.k.speed * (input.boost ? FLY_BOOST : 1);
    this.shifting = speed * Math.hypot(...input.move);
    const here = this.position();
    const way = inAxes(this.axes, input.move);
    const to = here.map((x, i) => x + speed * dt * way[i]) as Vec3;
    if (this.canHover(to)) this.hoverAt(to);
    // Past the margin the rocket lets go. A star just stops the ship.
    else if (this.k.body !== "star") {
      this.hoverAt(here);
      this.letGo = true;
      this.news.push(
        "No rocket can hover any closer: you are falling freely now. Keep going to cross the horizon.",
      );
    }
  }
}
