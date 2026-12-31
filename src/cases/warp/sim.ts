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
import { hiddenCone, placeAbreast, profile } from "../../warp/geometry";
import { WARP_KNOBS, type WarpKnobs } from "./knobs";
import { TRACK_PERIOD, bubbleOf, holdRadius } from "./scene";

/** Longest simulation step, in seconds. A frame is covered exactly, in steps no longer than this. */
const SIM_STEP = 1 / 240;
/** Seconds that the picture takes to fade out before the bubble starts again, and to come back. */
const FADE = 0.6;

/**
 * How far ahead of the bubble they are at the start of a pass, and how far behind at its end. Faster than
 * light it can not be seen coming, and comes into sight the later the further away you are. So it starts closer
 * then, to keep the wait short.
 */
const passFrom = (k: WarpKnobs, away: number): number =>
  k.warp > 1 ? Math.min(6, 20 - away * Math.sqrt(k.warp ** 2 - 1)) : 10;
const passTo = (k: WarpKnobs, away: number): number => 14 + Math.max(10, away) * k.warp;

const awayOf = ([, y, z]: Vec3): number => Math.hypot(y, z);
/** Where the camera alongside has the ship straight in front. */
const abreast = (k: WarpKnobs, away: number): number => placeAbreast(bubbleOf(k), away);
/** How high it is, against its distance: enough to look over the row of beacons in between. */
const OVER = 0.25;
/** Whether someone there sees the ship within about 40° of straight sideways, leaving out how the wall bends light. */
function inSight(k: WarpKnobs, at: Vec3): boolean {
  const away = awayOf(at);
  const seenAt = (angle: number) =>
    abreast(k, away) - away * (Math.tan(angle) + k.warp * (1 / Math.cos(angle) - 1));
  // Faster than light the first glimpse of it is at the angle whose sine is −1/v.
  const first = Math.max(-0.7, k.warp > 1 ? -Math.asin(1 / k.warp) : -0.7);
  return at[0] < seenAt(first) && at[0] > seenAt(0.7);
}
/** The same place, but further out by this much. */
function outBy([x, y, z]: Vec3, more: number): Vec3 {
  const away = Math.hypot(y, z);
  const f = Math.max(away + more, 0.5) / Math.max(away, 1e-6);
  return [x, y * f, z * f];
}

const UP: Vec3 = [0, 0, 1];
const mod = (x: number, m: number): number => ((x % m) + m) % m;

/** The place and the axes that a world starts with. */
function startOf(k: WarpKnobs): { at: Vec3; axes: Axes } {
  if (k.seat !== "aboard") {
    const outside = k.seat === "outside";
    const up = outside ? 0.3 * k.radius : OVER * k.away;
    const side = -Math.sqrt(k.away ** 2 - up ** 2);
    return {
      at: [outside ? passFrom(k, k.away) : abreast(k, k.away), side, up],
      axes: orthonormalAxes(UP, [0, side, outside ? 0 : up]),
    };
  }
  // In the very middle, over the ship and looking ahead.
  return { at: [0, 0, 0], axes: orthonormalAxes(UP, [-1, 0, 0]) };
}

/**
 * Someone on board of a warp bubble, or outside while it flies past. Places are in the bubble's frame.
 * There space runs back at v (1 − f). Outside you drift with it, which far away means to stand still
 * beside the track, and in the bubble to be carried along. On board you are held against it. Alongside each
 * picture is what someone outside sees at that place, so only the place is held and not the
 * observer.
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
    if (k.seat !== "outside") return 1;
    const pace = k.warp * k.timeScale;
    const left = pace > 0 ? (_at[0] + passTo(k, awayOf(_at))) / pace : Infinity;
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
    const from = passFrom(this.k, awayOf(this._at));
    this._track = mod(this._track + this._at[0] - from, TRACK_PERIOD);
    this._at = [from, this._at[1], this._at[2]];
    this.passTime = 0;
    this.carried = false;
    this.passed = false;
  }

  update(dt: number, input: InputFrame, k: WarpKnobs): void {
    const old = this.k;
    this.k = k;
    if (!this.started || this.leaves(old.seat)) {
      this.started = true;
      this.reset();
    } else if (k.seat !== "aboard") {
      if (k.away !== old.away) this.moveTo(outBy(this._at, k.away - old.away), old);
      else this.moveTo(this._at, old);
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
      this.moveTo([x + h * own[0] + drift, y + h * own[1], z + h * own[2]], k);
      this._track = mod(this._track + k.warp * time, TRACK_PERIOD);
      this.passTime += h;
    });
    if (k.seat === "aboard") this.keepUp();
    else if (k.seat === "outside") this.watchPass();
  }

  /** Whether a change of seat starts afresh. Between alongside and outside it keeps the moment. */
  private leaves(old: WarpKnobs["seat"]): boolean {
    const { seat } = this.k;
    if (seat === old) return false;
    if (seat === "aboard" || old === "aboard") return true;
    return seat === "alongside" && !inSight(this.k, this._at);
  }

  /**
   * Alongside, the camera also falls back or catches up when its distance or the bubble (`old` before)
   * changes, so that the ship stays where it is in the picture.
   */
  private moveTo(at: Vec3, old: WarpKnobs): void {
    const { k, _at } = this;
    const same =
      at[1] === _at[1] &&
      at[2] === _at[2] &&
      k.warp === old.warp &&
      k.radius === old.radius &&
      k.sigma === old.sigma;
    if (same || k.seat !== "alongside" || old.seat !== "alongside") this._at = at;
    else this._at = [at[0] + abreast(k, awayOf(at)) - abreast(old, awayOf(_at)), at[1], at[2]];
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
    if (x < -passTo(k, awayOf(this._at))) this.passAgain();
  }

  status(): string {
    const { k } = this;
    if (k.seat === "outside") {
      const [x, y, z] = this._at;
      const far = Math.hypot(x, y, z).toFixed(1);
      return `bubble ${far} away · ${x > 0 ? "coming" : "leaving"}`;
    }
    if (k.seat === "alongside") {
      const away = awayOf(this._at);
      return `${away.toFixed(1)} from its way · light took about ${away.toFixed(1)} to get here`;
    }
    const cone = (hiddenCone(k.warp) * 180) / Math.PI;
    return cone > 0
      ? `${cone.toFixed(0)}° round straight back: no star gets here`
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
