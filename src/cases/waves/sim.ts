import type { SpeedReadout } from "../../shell/case";
import { type ControlSet, FLY } from "../../shell/controls";
import type { InputFrame } from "../../shell/input";
import { defaultsOf } from "../../shell/knobs";
import {
  type Axes,
  type Vec3,
  dot3,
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
import { FIRST, LAST, hole, timeAtTurns, wavePhase } from "../../waves/merger";
import { ARCMIN, unitLength, unitSeconds } from "../../waves/units";
import { type Strain, around, largestShift, polar, strain } from "../../waves/wave";
import { WAVE_KNOBS, type WaveKnobs } from "./knobs";

/** Longest step of the flight, in seconds. */
const SIM_STEP = 1 / 60;
/** Nobody gets closer than this, in units of the holes' mass: nearer the wave is no wave yet. */
export const CLOSEST = 25;
/** Nor further away than this, in Earth–Sun distances. */
const FURTHEST = 20;
/** By now the remnant has all but stopped ringing. */
const QUIET = 60;

/**
 * Someone who hovers near two black holes that merge. Places are in Earth–Sun distances, with the orbit in the
 * plane z = 0. Time is in units of the holes' mass (merger.ts) and is that of the wave and of the light
 * from the holes, which arrive together.
 */
export class WaveSim implements Simulation<WaveKnobs> {
  k: WaveKnobs = defaultsOf(WAVE_KNOBS);

  private started = false;
  private _time = timeAtTurns(this.k.turns);
  private _at: Vec3 = [1, 0, 0];
  private _axes: Axes = orthonormalAxes([0, 0, 1], [1, 0, 0]);
  private velocity = [0, 0, 0];
  private toldClose = false;
  private readonly news: string[] = [];
  private readonly reached: string[] = [];

  constructor() {
    this.settle(this.k);
  }

  /** The time, with the strongest wave at 0. */
  get time(): number {
    return this._time;
  }
  /** The camera's place, and its axes: right, up, back. */
  get at(): Vec3 {
    return this._at;
  }
  get axes(): Axes {
    return this._axes;
  }
  /** The camera's place in units of the holes' mass. */
  get eye(): Vec3 {
    const unit = unitLength(this.suns);
    return this._at.map((x) => x / unit) as Vec3;
  }
  get suns(): number {
    return 1000 * this.k.mass;
  }

  /** The wave that passes the camera at that time. */
  strainAt(time: number): Strain {
    return this.k.wave ? strain(time, this.eye) : [0, 0];
  }

  controls(): ControlSet {
    return FLY;
  }

  reset(): void {
    this.settle(this.k);
    this.startAgain();
  }

  benchmark(): void {
    this.reset();
    this._time = 0;
  }

  onButton(key: string): void {
    if (key === "again") this.startAgain();
  }

  private startAgain(): void {
    this._time = timeAtTurns(this.k.turns);
  }

  /** Puts the camera where the knobs say, with the holes in the middle of the picture. */
  private settle(k: WaveKnobs): void {
    const tilt = (k.tilt * Math.PI) / 180;
    // From the side of −y, so that x goes to the right.
    this._at = [0, -k.distance * Math.sin(tilt), k.distance * Math.cos(tilt)];
    const { p, theta } = polar(this._at);
    // The orbit's axis is up. Seen from above it points at you, and y is up.
    this._axes = orthonormalAxes(theta.map((x) => -x) as Vec3, p);
    this.velocity = [0, 0, 0];
  }

  /** Goes to another distance or tilt, and turns so that what you look at stays in the same place. */
  private move(distance: number, tilt: number): void {
    const frame = (at: Vec3): Vec3[] => {
      const { p, theta, phi } = polar(at);
      return [p, theta, phi];
    };
    const old = frame(this._at);
    const [c, d] = around(this._at);
    // Not quite to the pole, where the angle round it would be lost.
    const angle = Math.max(tilt, 1e-4);
    const s = Math.sin(angle);
    this._at = [distance * s * c, distance * s * d, distance * Math.cos(angle)];
    const now = frame(this._at);
    const carry = (v: Vec3): Vec3 => {
      const parts = old.map((e) => dot3(v, e));
      return [0, 1, 2].map((i) => now.reduce((sum, e, j) => sum + parts[j] * e[i], 0)) as Vec3;
    };
    this._axes = orthonormalAxes(carry(this._axes[1]), carry(this._axes[2]));
  }

  update(dt: number, input: InputFrame, k: WaveKnobs): void {
    const before = this.k;
    this.k = k;
    if (!this.started) {
      this.started = true;
      this.reset();
    }
    if (k.turns !== before.turns) this.startAgain();
    if (k.distance !== before.distance || k.tilt !== before.tilt) {
      const far = k.distance !== before.distance ? k.distance : Math.hypot(...this._at);
      const z = this._at[2] / Math.hypot(...this._at);
      const tilt = k.tilt !== before.tilt ? (k.tilt * Math.PI) / 180 : Math.acos(z);
      this.move(far, tilt);
    }
    this._axes = lookAxes(this._axes, input.look);
    const target = flyTarget(input, k.speed);
    substeps(dt, SIM_STEP, (h) => {
      easeVelocity(this.velocity, target, h);
      const own = inAxes(this._axes, this.velocity);
      this._at = this._at.map((x, i) => x + h * own[i]) as Vec3;
      this.keepOff();
      this.pass((h * k.timeScale) / unitSeconds(this.suns));
    });
    // Also while time stands still: the mass may have grown.
    this.keepOff();
  }

  private keepOff(): void {
    const r = Math.hypot(...this._at);
    const least = CLOSEST * unitLength(this.suns);
    if (r >= least && r <= FURTHEST) return;
    const to = Math.min(Math.max(r, least), FURTHEST);
    this._at = this._at.map((x) => (x * to) / r) as Vec3;
    if (r >= least || this.toldClose || Math.hypot(...this.velocity) < 0.01) return;
    this.toldClose = true;
    this.news.push("This is as close as you can go. Nearer to the holes the wave has yet to form.");
  }

  private pass(by: number): void {
    const before = this._time;
    this._time += by;
    const passes = (t: number) => before < t && this._time >= t;
    if (passes(0)) {
      this.reached.push("merged");
      this.news.push("The two holes are one now. This is the strongest wave.");
    }
    if (passes(QUIET)) {
      const left = largestShift(this.strainAt(this._time)) * ARCMIN;
      this.reached.push("quiet");
      this.news.push(
        left > 0.05
          ? `The wave has passed, but the stars do not go back all the way. Beside the holes they stay ${left.toFixed(1)}′ off. That is the wave's memory. They also sink towards the hole, which has lost a twentieth of its mass.`
          : "The wave has passed.",
      );
    }
  }

  status(): string {
    const seconds = Math.round(Math.abs(this._time) * unitSeconds(this.suns));
    const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")} min`;
    return this._time < 0 ? `merger in ${clock}` : `merged ${clock} ago`;
  }

  speed(): SpeedReadout {
    const t = this._time;
    const now = this.strainAt(t);
    const sway = largestShift(now) * ARCMIN;
    const far = Math.hypot(...this._at);
    const rows: [string, string][] = [["You are away", `${far.toFixed(2)} Earth–Sun`]];
    // Later the wave is too weak to have a length.
    if (t < QUIET) {
      const turning = Math.max(wavePhase(t + 0.5) - wavePhase(t - 0.5), 1e-6);
      rows.push([
        "One wave takes",
        `${((Math.PI / turning) * unitSeconds(this.suns)).toFixed(0)} s`,
      ]);
    }
    if (t < 0) rows.push(["Each hole moves at", `${Math.hypot(...hole(t).v).toFixed(2)} c`]);
    rows.push(["Stretch of space", `${(200 * largestShift(now)).toFixed(3)} %`]);
    return { title: "The wave shifts stars by up to", value: `${sway.toFixed(1)}′`, rows };
  }

  /** How far the run is. */
  progress(): number {
    const first = timeAtTurns(this.k.turns);
    return Math.min(Math.max((this._time - first) / (QUIET - first), 0), 1);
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
    return encodeNumbers([...this._at, ...up, ...back, Math.min(this._time, 10 * LAST)]);
  }

  setPose(pose: string): boolean {
    const xs = decodeNumbers(pose, 10);
    const axes = xs && parseAxes(xs.slice(3, 6), xs.slice(6, 9));
    if (!axes || !(Math.hypot(xs[0], xs[1], xs[2]) > 1e-3)) return false;
    this._at = [xs[0], xs[1], xs[2]];
    this._axes = axes;
    this.velocity = [0, 0, 0];
    this._time = Math.min(Math.max(xs[9], FIRST), 10 * LAST);
    this.keepOff();
    return true;
  }
}
