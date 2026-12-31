import { roundTrip, stepFrom } from "../../godel/geometry";
import type { Trip } from "../../godel/trip";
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
import { travelReadout } from "../speed-readout";
import { GODEL_KNOBS, type GodelKnobs } from "./knobs";
import { EYES, LIGHT, earthAt, edgeOf, showTimes, travellerSeen, tripFor } from "./scene";

const SIM_STEP = 1 / 240;
/** Seconds that the picture takes to fade out before the show starts again, and to come back. */
const FADE = 0.6;
/** Nobody gets further from the middle, or from the floor, than this (m). */
const FURTHEST = 60;
const HIGHEST = 30;

const START: { at: Vec3; axes: Axes } = {
  at: [0, 0, EYES],
  axes: orthonormalAxes([0, 0, 1], [0, -1, 0]),
};

const turnedBy = ([x, y, z]: Vec3, angle: number): Vec3 => {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return [c * x - s * y, s * x + c * y, z];
};

/**
 * You in a garden in Gödel's universe. Your place is given in the garden's coordinates, and your axes are
 * those that the garden's middle has after it was moved to you along the shortest way (geometry.ts).
 */
export class GodelSim implements Simulation<GodelKnobs> {
  k: GodelKnobs = defaultsOf(GODEL_KNOBS);

  private started = false;
  private _at: Vec3 = START.at;
  private _axes: Axes = START.axes;
  private _trip = tripFor(this.k);
  private _time = showTimes(edgeOf(this.k))[0];
  private _seconds = 0;
  private velocity = [0, 0, 0];
  /** Real seconds since the show began. */
  private shown = FADE;
  private flat = false;
  private told = false;
  private readonly news: string[] = [];
  private readonly reached: string[] = [];

  /** The camera's place: x, y in the garden, and the height above the floor. */
  get at(): Vec3 {
    return this._at;
  }
  /** Its axes: right, up, back. */
  get axes(): Axes {
    return this._axes;
  }
  /** The time at the camera (metres of light travel). The traveller leaves at 0. */
  get time(): number {
    return this._time;
  }
  /** Seconds of the garden's time since the world was opened. */
  get seconds(): number {
    return this._seconds;
  }
  /** Another object whenever the trip has changed. */
  get trip(): Trip | undefined {
    return this._trip;
  }
  /** 0 to 1: the picture is dark for a moment when the show starts again. */
  get brightness(): number {
    if (!this._trip) return 1;
    const left = (showTimes(edgeOf(this.k))[1] - this._time) / LIGHT / (this.k.timeScale || 1e-9);
    return Math.min(1, Math.max(0, Math.min(this.shown, left) / FADE));
  }

  controls(): ControlSet {
    return FLY;
  }

  reset(): void {
    this.place(START.at, START.axes);
    this.rewind();
    this._seconds = 0;
    this.shown = FADE;
  }

  benchmark(): void {
    this.reset();
    this._time = 0;
  }

  private place(at: Vec3, axes: Axes): void {
    this._at = at;
    this._axes = axes;
    this.velocity = [0, 0, 0];
  }

  private rewind(): void {
    this._time = showTimes(edgeOf(this.k))[0];
    this.shown = 0;
    this.told = false;
  }

  onButton(key: string): void {
    if (key === "again") this.rewind();
  }

  update(dt: number, input: InputFrame, k: GodelKnobs): void {
    const old = this.k;
    this.k = k;
    const first = !this.started;
    this.started = true;
    if (first || old.rotation !== k.rotation || old.traveller !== k.traveller) {
      // The same moment of the show, which takes longer the larger the loop is.
      const [was, is] = [edgeOf(old), edgeOf(k)];
      const had = this._trip !== undefined;
      this._trip = tripFor(k);
      if (first || (this._trip && !had)) this._time = showTimes(is)[0];
      else if (this._trip) this._time *= is / was;
    }
    this._axes = lookAxes(this._axes, input.look);
    const target = flyTarget(input, k.speed);
    const R = edgeOf(k);
    substeps(dt, SIM_STEP, (h) => {
      easeVelocity(this.velocity, target, h);
      const [vx, vy, vz] = inAxes(this._axes, this.velocity);
      const [x, y, z] = this._at;
      const { q, turn } = stepFrom(R, [x, y], [h * vx, h * vy]);
      const height = Math.min(HIGHEST, Math.max(-HIGHEST, z + h * vz));
      if (Math.hypot(...q) < FURTHEST) {
        this._at = [...q, height];
        this._axes = this._axes.map((a) => turnedBy(a, turn)) as Axes;
      } else this._at = [x, y, height];
      this._time += h * k.timeScale * LIGHT;
      this._seconds += h * k.timeScale;
      this.shown += h;
    });
    const [u, b] = [this._axes[1], this._axes[2]];
    this._axes = orthonormalAxes(u, b);
    if (this._trip && this._time > showTimes(R)[1]) this.rewind();
    this.watch();
  }

  private watch(): void {
    const { k } = this;
    if (k.rotation === 0) this.flat = true;
    if (this.flat && k.rotation >= 4) {
      this.flat = false;
      this.reached.push("wound");
    }
    if (k.earth !== "none" && k.rotation >= 1 && earthAt(k, this._seconds) > 1.1)
      this.reached.push("vanished");
    if (!this.told && this.twice) {
      this.told = true;
      this.reached.push("twice");
      this.news.push(
        "The traveller is back, and has not left yet. Compare the two clocks: the older one has lived through the whole loop.",
      );
    }
  }

  /** Whether the light of both travellers, before the trip and after it, reaches you now. */
  get twice(): boolean {
    if (!this._trip) return false;
    const seen = travellerSeen(this);
    if (!seen?.after) return false;
    // The light of someone d away left about d ago.
    const ago = (q: readonly number[]): number => -Math.hypot(q[0], q[1]);
    const { before, after } = seen;
    return ago(after.q) > after.from && ago(before.q) < before.to;
  }

  status(): string {
    const { k } = this;
    if (k.rotation === 0) return "no rotation: ordinary flat space";
    // By a ruler. The coordinate radius of the edge is R.
    const far = edgeOf(k) * Math.asinh(1);
    const edge = `you see ${far.toFixed(far < 100 ? 1 : 0)} m far`;
    return this.twice ? `${edge} · one traveller, twice` : edge;
  }

  speed(): SpeedReadout {
    const { k } = this;
    const base = travelReadout(Math.hypot(...this.velocity), k);
    if (k.rotation === 0 || !k.yourself) return base;
    const late = roundTrip(edgeOf(k)) / LIGHT;
    return { ...base, rows: [...base.rows, ["You see yourself", `${late.toFixed(1)} s late`]] };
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
    return encodeNumbers([...this._at, ...up, ...back, this._time, this._seconds]);
  }

  setPose(pose: string): boolean {
    const xs = decodeNumbers(pose, 11);
    const axes = xs && parseAxes(xs.slice(3, 6), xs.slice(6, 9));
    if (!xs || !axes) return false;
    if (Math.hypot(xs[0], xs[1]) > FURTHEST || Math.abs(xs[2]) > HIGHEST) return false;
    this.place([xs[0], xs[1], xs[2]], axes);
    const [from, to] = showTimes(edgeOf(this.k));
    this._time = Math.min(to, Math.max(from, xs[9]));
    this._seconds = Math.max(0, xs[10]);
    this.shown = FADE;
    return true;
  }
}
