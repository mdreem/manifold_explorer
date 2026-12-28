import type { SpeedReadout } from "../../shell/case";
import { type ControlSet, FLY } from "../../shell/controls";
import type { InputFrame } from "../../shell/input";
import { defaultsOf } from "../../shell/knobs";
import {
  type Axes,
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
import { hiddenCone, profile } from "../../warp/geometry";
import { WARP_KNOBS, type WarpKnobs } from "./knobs";
import { TRACK_PERIOD, bubbleOf, holdRadius } from "./scene";

/** Longest simulation step, in seconds. A frame is covered exactly, in steps no longer than this. */
const SIM_STEP = 1 / 240;
/** Seconds that the picture takes to fade out before the bubble starts again, and to come back. */
const FADE = 0.6;

/** Where someone outside waits: beside the track, further out than its beacons. */
const besideTrack = (k: WarpKnobs): number => k.radius + 7;
/**
 * How far ahead of the bubble they are at the start of a pass, and how far behind at its end. Faster than
 * light it can not be seen coming, so there is nothing to wait for.
 */
const passFrom = (k: WarpKnobs): number => (k.warp > 1 ? 6 : 10);
const passTo = (k: WarpKnobs): number => 14 + 10 * k.warp;

const UP: Vec3 = [0, 0, 1];
const mod = (x: number, m: number): number => ((x % m) + m) % m;

/** The place and the axes that a world starts with. */
function startOf(k: WarpKnobs): { at: Vec3; axes: Axes } {
  if (k.seat === "outside")
    return {
      at: [passFrom(k), -besideTrack(k), 0.3 * k.radius],
      axes: orthonormalAxes(UP, [0, -1, 0]),
    };
  // In the very middle, over the ship and looking ahead.
  return { at: [0, 0, 0], axes: orthonormalAxes(UP, [-1, 0, 0]) };
}

/**
 * Someone on board of a warp bubble, or outside while it flies past. Places are in the bubble's frame.
 * There space runs back at v (1 − f). Outside you drift with it, which far away means to stand still
 * beside the track, and in the bubble to be carried along. On board you are held against it.
 */
export class WarpSim implements Simulation<WarpKnobs> {
  k: WarpKnobs = defaultsOf(WARP_KNOBS);

  private started = false;
  private _at: Vec3 = startOf(this.k).at;
  private _axes: Axes = startOf(this.k).axes;
  private _track = 0;
  private velocity = [0, 0, 0];
  /** Seconds since the current pass began. */
  private passTime = 0;
  private carried = false;
  private passed = false;
  private toldHold = false;
  private readonly news: string[] = [];
  private readonly reached: string[] = [];

  /** The camera's place in the bubble's frame. */
  get at(): Vec3 {
    return this._at;
  }
  /** Its axes: right, up, back. */
  get axes(): Axes {
    return this._axes;
  }
  /** How far along the track the bubble is, within one period of the track. */
  get track(): number {
    return this._track;
  }
  /** 0 to 1: the picture is dark for a moment while the bubble goes back to its start. */
  get brightness(): number {
    const { k, _at } = this;
    if (k.seat === "aboard") return 1;
    const pace = k.warp * k.timeScale;
    const left = pace > 0 ? (_at[0] + passTo(k)) / pace : Infinity;
    return Math.min(1, Math.max(0, Math.min(this.passTime, left) / FADE));
  }

  controls(): ControlSet {
    return FLY;
  }

  reset(): void {
    const { at, axes } = startOf(this.k);
    this.place(at, axes);
    // At once: only a repeated pass fades in.
    this.passTime = FADE;
  }

  benchmark(): void {
    this.reset();
    this._track = 0;
  }

  private place(at: Vec3, axes: Axes): void {
    this._at = at;
    this._axes = axes;
    this.velocity = [0, 0, 0];
    this.carried = false;
    this.passed = false;
  }

  onButton(key: string): void {
    if (key === "again") this.passAgain();
  }

  /** The bubble goes back to where it came from. You and what is around you stay. */
  private passAgain(): void {
    const from = passFrom(this.k);
    this._track = mod(this._track + this._at[0] - from, TRACK_PERIOD);
    this._at = [from, this._at[1], this._at[2]];
    this.passTime = 0;
    this.carried = false;
    this.passed = false;
  }

  update(dt: number, input: InputFrame, k: WarpKnobs): void {
    const moved = k.seat !== this.k.seat;
    this.k = k;
    if (!this.started || moved) {
      this.started = true;
      this.reset();
    }
    this._axes = lookAxes(this._axes, input.look);
    const target = flyTarget(input, k.speed);
    const b = bubbleOf(k);
    substeps(dt, SIM_STEP, (h) => {
      easeVelocity(this.velocity, target, h);
      const own = inAxes(this._axes, this.velocity);
      const time = h * k.timeScale;
      const drift =
        k.seat === "outside" ? -k.warp * profile(b, Math.hypot(...this._at)).rest * time : 0;
      const [x, y, z] = this._at;
      this._at = [x + h * own[0] + drift, y + h * own[1], z + h * own[2]];
      this._track = mod(this._track + k.warp * time, TRACK_PERIOD);
      this.passTime += h;
    });
    if (k.seat === "aboard") this.keepUp();
    else this.watchPass();
  }

  /** On board nobody gets to where space runs back faster than they could keep up with. */
  private keepUp(): void {
    const r = Math.hypot(...this._at);
    const most = holdRadius(bubbleOf(this.k));
    if (r <= most) return;
    this._at = this._at.map((x) => (x * most) / r) as Vec3;
    // Turning the speed up can move the limit past you. That is no attempt to leave.
    if (this.toldHold || Math.hypot(...this.velocity) < 0.1) return;
    this.toldHold = true;
    this.news.push(
      "This is as far out as you can be and keep up with the ship. Beyond, space runs back so fast that you would have to go faster than light through it.",
    );
  }

  private watchPass(): void {
    const { k } = this;
    const [x] = this._at;
    const { f } = profile(bubbleOf(k), Math.hypot(...this._at));
    if (!this.carried && k.warp > 0 && f > 0.9) {
      this.carried = true;
      this.reached.push("carried");
      this.news.push(
        "The bubble has picked you up: space carries you along with it. You feel no push at all.",
      );
    }
    if (!this.passed && k.warp > 1 && x < -5) {
      this.passed = true;
      this.reached.push("passed");
    }
    if (x < -passTo(k)) this.passAgain();
  }

  status(): string {
    const { k } = this;
    if (k.seat === "outside") {
      const [x, y, z] = this._at;
      const far = Math.hypot(x, y, z).toFixed(1);
      return `bubble ${far} away · ${x > 0 ? "coming" : "leaving"}`;
    }
    const cone = (hiddenCone(k.warp) * 180) / Math.PI;
    return cone > 0
      ? `${cone.toFixed(0)}° around straight back: hidden`
      : "light from everywhere reaches you";
  }

  speed(): SpeedReadout {
    const { k } = this;
    const rows: [string, string][] = [
      ["You move at", `${Math.hypot(...this.velocity).toFixed(1)} units/s`],
    ];
    if (k.beta) rows.push(["View boost", `${k.beta.toFixed(2).replace("-", "−")} c`]);
    // Light from straight ahead gains 1 + v on its way to the middle of the bubble.
    if (k.seat === "aboard" && k.doppler)
      rows.push(["Light ahead, on the ship", `×${(1 + k.warp).toFixed(2)}`]);
    return { title: "The bubble moves at", value: `${k.warp.toFixed(2)} c`, rows };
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
    return encodeNumbers([...this._at, ...up, ...back, this._track]);
  }

  setPose(pose: string): boolean {
    const xs = decodeNumbers(pose, 10);
    const axes = xs && parseAxes(xs.slice(3, 6), xs.slice(6, 9));
    if (!axes || !xs.every(Number.isFinite)) return false;
    this.place([xs[0], xs[1], xs[2]], axes);
    this._track = mod(xs[9], TRACK_PERIOD);
    this.passTime = FADE;
    return true;
  }
}
