import { speedText } from "../../math/boost";
import {
  type Falling,
  type Pair,
  fall,
  gammaOfW,
  nearest,
  pairOf,
  potential,
  push,
} from "../../pair/geometry";
import type { SpeedReadout } from "../../shell/case";
import { type ControlSet, FLY_LINES } from "../../shell/controls";
import type { InputFrame } from "../../shell/input";
import { defaultsOf } from "../../shell/knobs";
import {
  type Axes,
  FLY_BOOST,
  type Vec3,
  easeVelocity,
  flyTarget,
  inAxes,
  lookAxes,
  orthonormalAxes,
  parseAxes,
} from "../../shell/motion";
import type { Simulation } from "../../shell/split-world";
import { substeps } from "../../shell/substeps";
import { decodeNumbers, encodeNumbers } from "../../shell/url-state";
import { lightSpeedReadout } from "../speed-readout";
import { PAIR_KNOBS, type PairKnobs } from "./knobs";
import { cameraFrame } from "./scene";

/** Longest simulation step, in seconds. A frame is covered exactly, in steps no longer than this. */
const SIM_STEP = 1 / 240;
/** A falling ship moves about this share of its distance from the nearer hole in one step at most. */
const SHORT = 0.03;
/** A hovering ship this slow, as a share of its speed, stands still. */
const STANDS = 0.005;
/** Proper acceleration (M⁻¹) per unit of the speed knob. */
const THRUST = 0.02;
/** No nearer to a hole than this share of its mass: there everything is dark but one bright spot. */
const LEAST = 0.05;
/** No further out than this. */
const MOST = 500;
/** Someone who floats for so many seconds, this close to the holes, has got the point. */
const FLOAT = { seconds: 5, within: 10 } as const;

/** In front of the holes and a little above them, looking at the middle between them. */
const START: Vec3 = [0, -15, 1.5];
const UP: Vec3 = [0, 0, 1];
const startAxes = (): Axes => orthonormalAxes(UP, START);

/** A ship near two black holes that hold still. It hovers, or it falls. */
export class PairSim implements Simulation<PairKnobs> {
  k: PairKnobs = defaultsOf(PAIR_KNOBS);

  private _pair: Pair = pairOf(1, this.k.mass, this.k.apart);
  private ship: Falling = { at: START, w: [0, 0, 0] };
  private _axes: Axes = startAxes();
  /** Speed at which the keys shift a hovering ship: right, up, forward (M/s). */
  private velocity = [0, 0, 0];
  private floating = 0;
  private wasZoomed = false;
  private wasBetween = false;
  private readonly news: string[] = [];
  private readonly reached: string[] = [];

  get pair(): Pair {
    return this._pair;
  }
  /** The camera's place. */
  get at(): Vec3 {
    return this.ship.at;
  }
  /** Its velocity times γ, for those at rest there. */
  get w(): Vec3 {
    return this.ship.w;
  }
  /** Its axes: right, up, back. */
  get axes(): Axes {
    return this._axes;
  }

  private get falling(): boolean {
    return this.k.motion === "fall";
  }

  controls(): ControlSet {
    const { falling } = this;
    return {
      mode: "ship",
      lines: [
        {
          actions: ["forward", "left", "back", "right"],
          label: falling ? "fire thrusters" : "move",
        },
        { actions: ["up", "down"], label: falling ? "thrust up / down" : "up / down" },
        ...FLY_LINES.slice(2),
      ],
    };
  }

  reset(): void {
    this.place({ at: START, w: [0, 0, 0] }, startAxes());
  }

  benchmark(): void {
    this.reset();
  }

  private place(ship: Falling, axes: Axes): void {
    this.ship = ship;
    this._axes = axes;
    this.velocity = [0, 0, 0];
    this.floating = 0;
  }

  update(dt: number, input: InputFrame, k: PairKnobs): void {
    const before = this.k;
    this.k = k;
    if (k.apart !== before.apart || k.mass !== before.mass) {
      this._pair = pairOf(1, k.mass, k.apart);
      this.keepOut();
    }
    // Let go of, or caught: at rest either way.
    if (k.motion !== before.motion) this.place({ at: this.at, w: [0, 0, 0] }, this._axes);
    const [yaw, pitch, roll] = input.look;
    // Not turned means exactly the same axes, so that a view that holds still does so to the last digit.
    if (yaw || pitch || roll)
      this._axes = lookAxes(this._axes, [yaw / k.zoom, pitch / k.zoom, roll]);
    if (this.falling) this.fall(dt, input);
    else this.hover(dt, input);
    this.watch(dt);
  }

  private hover(dt: number, input: InputFrame): void {
    const target = flyTarget(input, this.k.speed);
    substeps(dt, SIM_STEP, (h) => {
      easeVelocity(this.velocity, target, h);
      // It would take seconds to stop altogether.
      const speed = Math.hypot(...this.velocity);
      if (!Math.hypot(...target) && speed < STANDS * this.k.speed) this.velocity = [0, 0, 0];
      const way = inAxes(this._axes, this.velocity);
      this.ship = { at: this.at.map((x, i) => x + h * way[i]) as Vec3, w: this.w };
      this.keepOut();
    });
  }

  private fall(dt: number, input: InputFrame): void {
    const { charge, speed, timeScale } = this.k;
    const thrust = THRUST * speed * (input.boost ? FLY_BOOST : 1);
    const pushed = inAxes(this._axes, input.move);
    let left = Math.min(dt, 0.25) * timeScale;
    while (left > 1e-12) {
      const { distance } = nearest(this._pair, this.at);
      const pace = Math.hypot(...this.w) / potential(this._pair, this.at).u;
      const h = Math.min(left, 0.05, (SHORT * distance) / Math.max(pace, 0.05));
      left -= h;
      const w = push(this.w, pushed.map((x) => x * thrust * h) as Vec3);
      this.ship = fall(this._pair, { at: this.at, w }, charge, h);
      if (this.arrived() || this.gone()) return;
    }
  }

  /** A ship is kept a little away from both horizons, by moving it off the line through them, and within sight. */
  private keepOut(): void {
    const [x, y, z] = this.at;
    const across = Math.hypot(y, z);
    const least = Math.max(
      ...this._pair.map(({ at, mass }) =>
        Math.sqrt(Math.max((LEAST * mass) ** 2 - (x - at[0]) ** 2, 0)),
      ),
    );
    if (across < least) {
      const [dy, dz] = across > 0 ? [y / across, z / across] : [-1, 0];
      this.ship = { at: [x, least * dy, least * dz], w: this.w };
    }
    const far = Math.hypot(...this.at);
    if (far > MOST) this.ship = { at: this.at.map((x) => (x * MOST) / far) as Vec3, w: this.w };
  }

  /** Whether the fall has ended at a horizon. */
  private arrived(): boolean {
    const { hole, distance } = nearest(this._pair, this.at);
    if (distance >= LEAST * this._pair[hole].mass) return false;
    this.reached.push("horizon");
    this.news.push(
      "You are about to cross the horizon. By your clock it is a moment away. Those outside never see it happen. This world ends here, so back to the start.",
    );
    this.reset();
    return true;
  }

  private gone(): boolean {
    if (Math.hypot(...this.at) <= MOST) return false;
    this.news.push("You have left the holes far behind. Back to the start.");
    this.reset();
    return true;
  }

  /** In the gap between the holes. */
  private isBetween(): boolean {
    const [a, b] = this._pair;
    const [x, y, z] = this.at;
    return b.mass > 0 && x > a.at[0] && x < b.at[0] && Math.hypot(y, z) < 0.25 * this.k.apart;
  }

  private watch(dt: number): void {
    const { k } = this;
    const zoomed = k.zoom >= 20;
    if (zoomed && !this.wasZoomed) this.reached.push("zoomed");
    this.wasZoomed = zoomed;
    const between = this.isBetween();
    if (between && !this.wasBetween) this.reached.push("between");
    this.wasBetween = between;
    const still = Math.hypot(...this.w) < 0.01 && Math.hypot(...this.at) < FLOAT.within;
    if (!this.falling || k.charge < 1 || !still) {
      this.floating = 0;
      return;
    }
    const before = this.floating;
    this.floating += dt;
    if (before < FLOAT.seconds && this.floating >= FLOAT.seconds) this.reached.push("float");
  }

  status(): string {
    const { distance } = nearest(this._pair, this.at);
    const how = this.falling ? "free fall" : "hovering";
    const which = this._pair[1].mass > 0 ? "the nearer hole" : "the hole";
    return `${distance.toFixed(2)} M from ${which} · ${how}`;
  }

  speed(): SpeedReadout {
    const { u } = potential(this._pair, this.at);
    const own = gammaOfW(this.w);
    const shift = Math.hypot(...this.velocity);
    return lightSpeedReadout({
      gamma: cameraFrame(this)[0][3],
      own: this.falling ? speedText(own) : "hovering",
      boost: this.k.beta,
      more: [
        // Both from how deep you are and, in free fall, from how fast.
        ["Your clock against far away", `×${(1 / (u * own)).toFixed(2)}`],
        ...(!this.falling && shift > 0.05
          ? [["Ship shifts by", `${shift.toFixed(1)} M/s`] as const]
          : []),
      ],
    });
  }

  achieved(): string[] {
    return this.reached.splice(0);
  }

  events(): string[] {
    return this.news.splice(0);
  }

  readonly poseVersion = 1;

  getPose(): string {
    const [, up, back] = this._axes;
    return encodeNumbers([...this.at, ...this.w, ...up, ...back]);
  }

  setPose(pose: string): boolean {
    const xs = decodeNumbers(pose, 12);
    const axes = xs && parseAxes(xs.slice(6, 9), xs.slice(9, 12));
    if (!axes || !xs.every(Number.isFinite)) return false;
    const w: Vec3 = this.falling ? [xs[3], xs[4], xs[5]] : [0, 0, 0];
    this.place({ at: [xs[0], xs[1], xs[2]], w }, axes);
    this.keepOut();
    return true;
  }
}
