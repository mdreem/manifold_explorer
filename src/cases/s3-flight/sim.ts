import * as S3 from "../../math/s3";
import { SPHERICAL, parseFrame } from "../../math/space";
import type { SpeedReadout } from "../../shell/case";
import { type ControlSet, FLY } from "../../shell/controls";
import { applyLook, flyStep } from "../../shell/flight-step";
import type { InputFrame } from "../../shell/input";
import { defaultsOf } from "../../shell/knobs";
import { flyTarget } from "../../shell/motion";
import type { Simulation } from "../../shell/split-world";
import { substeps } from "../../shell/substeps";
import { decodeNumbers, encodeNumbers } from "../../shell/url-state";
import { travelReadout } from "../speed-readout";
import { FLIGHT_KNOBS, type FlightKnobs } from "./knobs";
import { type Scene, buildScene } from "./scenes";
import { Trail } from "./trail";

/** Longest simulation step, in seconds. A frame is covered exactly, in steps no longer than this. */
const SIM_STEP = 1 / 120;
/** The chase camera is this far above and behind the ship (m). */
const CHASE = { above: 0.7, behind: 3 } as const;
/** Radius of the largest rocks (m). */
const ROCK = 0.25;
/** This near to the antipode, or to the start, counts as there (parts of the way between them). */
const THERE = 0.03;

/** The knobs that the scene depends on. */
const SCENE_KEYS = [
  "scene",
  "R",
  "thickness",
  "knotP",
  "knotQ",
  "hopfRings",
  "hopfFibres",
  "dust",
] as const satisfies readonly (keyof FlightKnobs)[];

const sceneOf = (k: FlightKnobs): Scene =>
  buildScene(k.scene, {
    rodRadius: k.thickness / 2 / k.R,
    knotP: k.knotP,
    knotQ: k.knotQ,
    hopfRings: k.hopfRings,
    hopfFibres: k.hopfFibres,
    dustCount: k.dust,
    dustSize: ROCK / k.R,
  });

/**
 * A ship in S³. Its frame is an SO(4) matrix; thrust slides it along the geodesic it faces, and
 * looking around rotates it.
 */
export class FlightSim implements Simulation<FlightKnobs> {
  k: FlightKnobs = defaultsOf(FLIGHT_KNOBS);

  private _scene = sceneOf(this.k);
  private _ship = this._scene.start;
  private _trail = new Trail();
  private velocity = [0, 0, 0];
  private _time = 0;
  /** Metres flown since the start, and whether we have been near the antipode since. */
  private flown = 0;
  private wentFar = false;
  private _exports = 0;
  private readonly news: string[] = [];
  private readonly reached: string[] = [];

  /** What is in the sphere; another object after a knob changed it. */
  get scene(): Scene {
    return this._scene;
  }
  /** The ship's frame: right, up, back and position. */
  get ship(): S3.S3Isometry {
    return this._ship;
  }
  /** The markers behind the ship; another object after a new start. */
  get trail(): Trail {
    return this._trail;
  }
  /** Seconds since the start. */
  get time(): number {
    return this._time;
  }
  /** How often the export of the view was asked for. */
  get exports(): number {
    return this._exports;
  }
  /** The camera's frame: the ship itself, or behind and above it in chase view. */
  get camera(): S3.S3Isometry {
    const { view, R } = this.k;
    if (view !== "chase") return this._ship;
    const back = S3.tangentAtOrigin(0, CHASE.above / R, CHASE.behind / R);
    return S3.compose(this._ship, S3.translation(back));
  }

  controls(): ControlSet {
    return FLY;
  }

  reset(): void {
    this._ship = this._scene.start;
    this._trail = new Trail();
    this.velocity = [0, 0, 0];
    this.flown = 0;
    this.wentFar = false;
  }

  /** A fixed, slightly turned view, so that the benchmark sees both near and far images. */
  benchmark(): void {
    this.reset();
    this._ship = applyLook(this._ship, [0.35, 0.2, 0]);
  }

  onButton(key: string): void {
    if (key === "export") this._exports++;
  }

  update(dt: number, input: InputFrame, k: FlightKnobs): void {
    const before = this.k;
    this.k = k;
    if (SCENE_KEYS.some((key) => k[key] !== before[key])) this._scene = sceneOf(k);
    if (k.scene !== before.scene) this.reset();
    this._time += dt;

    // Rotation straight from this frame's input (mouse deltas are per frame, not per step).
    let f = applyLook(this._ship, input.look);
    const target = flyTarget(input, k.speed);
    substeps(dt, SIM_STEP, (h) => {
      f = flyStep(SPHERICAL, k.R, f, this.velocity, target, h) as S3.S3Isometry;
      this.flown += Math.hypot(...this.velocity) * h;
    });
    this._ship = S3.reorthonormalize(f);
    this.watchJourney();
    if (k.trail) this._trail.follow(this._ship, k.R);
  }

  /** Geodesic distance from the start, as a fraction of πR (1 = the antipode). */
  private fromStart(): number {
    const [here, start] = [this._ship, this._scene.start].map(S3.framePosition);
    return S3.distance(here, start) / Math.PI;
  }

  private watchJourney(): void {
    const x = this.fromStart();
    if (!this.wentFar && x > 1 - THERE) {
      this.wentFar = true;
      this.news.push("You are at your antipode: as far from the start as S³ allows.");
      this.reached.push("antipode");
    } else if (this.wentFar && x < THERE) {
      this.wentFar = false;
      this.news.push("Back where you started, without ever turning round.");
      this.reached.push("home");
    }
  }

  /** The lap round S³ (2πR), as the ring by the status line. */
  progress(): number {
    return (this.flown / (2 * Math.PI * this.k.R)) % 1;
  }

  status(): string {
    return `${(this.fromStart() * Math.PI * this.k.R).toFixed(1)} m from the start`;
  }

  speed(): SpeedReadout {
    return travelReadout(Math.hypot(...this.velocity), this.k);
  }

  achieved(): string[] {
    return this.reached.splice(0);
  }

  events(): string[] {
    return this.news.splice(0);
  }

  readonly poseVersion = 1;

  getPose(): string {
    return encodeNumbers(this._ship);
  }

  setPose(pose: string): boolean {
    const xs = decodeNumbers(pose, 16);
    const ship = xs && parseFrame(SPHERICAL, xs);
    if (!ship) return false;
    this._ship = ship as S3.S3Isometry;
    // The ship did not fly here, so no crumbs lead here.
    this._trail = new Trail();
    this.velocity = [0, 0, 0];
    // The way out counts again, unless this is its end.
    this.wentFar = this.fromStart() > 1 - THERE;
    return true;
  }
}
