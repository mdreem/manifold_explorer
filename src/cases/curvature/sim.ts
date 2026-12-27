import { type Mat4, identity } from "../../math/mat4";
import {
  type CanonicalPose,
  frameFromPose,
  parsePose,
  poseFromFrame,
  poseNumbers,
} from "../../math/canonical-pose";
import { type ScaledSpace, spaceOfCurvature } from "../../math/space";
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
import { CURVATURE_KNOBS, type CurvatureKnobs } from "./knobs";
import { curvatureOf } from "./dial";

/** Longest simulation step, in seconds. A frame is covered exactly, in steps no longer than this. */
const SIM_STEP = 1 / 120;
/**
 * Where space goes on for ever, the viewer stays within this distance (m) of the centre, so that
 * they do not lose the grid. A single S³ needs no such limit: straight on leads back.
 */
export const LEASH = 9;
/** How fast a viewer beyond the leash is brought back (1/s), after S³ was turned into flat space. */
const REEL_RATE = 3;
/** The viewer has left the edge when they are this much (m) inside it. */
const OFF_THE_EDGE = 0.2;
const START: CanonicalPose = { pos: [0.6, 0.9, 5], rot: identity() };

/** The curvature in each pane: the dial's, or −|κ|, 0, +|κ| side by side. */
function curvatures({ kappa, layout }: CurvatureKnobs): number[] {
  if (layout !== "compare") return [curvatureOf(kappa)];
  const m = Math.abs(kappa) < 0.05 ? 0.6 : Math.abs(kappa);
  return [curvatureOf(-m), 0, curvatureOf(m)];
}

/**
 * The viewer's flight through a space of any curvature. They fly in the last pane's space; the
 * pose is then carried to the form all spaces share, so every pane shows the same place.
 */
export class CurvatureSim implements Simulation<CurvatureKnobs> {
  k: CurvatureKnobs = defaultsOf(CURVATURE_KNOBS);

  private _spaces = curvatures(this.k).map(spaceOfCurvature);
  private pose = START;
  private velocity = [0, 0, 0];
  private _time = 0;
  private seenEnds = { neg: false, pos: false };
  private compared = false;
  private atEdge = false;
  private readonly reached: string[] = [];
  private readonly news: string[] = [];

  /** The space in each pane, from left to right. */
  get spaces(): readonly ScaledSpace[] {
    return this._spaces;
  }
  /** Seconds since the start. */
  get time(): number {
    return this._time;
  }
  /** The viewer's distance (m) from the centre. */
  get distance(): number {
    return Math.hypot(...this.pose.pos);
  }
  /** The viewer's frame in one of the spaces. */
  frameIn(s: ScaledSpace): Mat4 {
    return frameFromPose(s, this.pose);
  }

  controls(): ControlSet {
    return FLY;
  }

  reset(): void {
    this.pose = START;
    this.velocity = [0, 0, 0];
    this.atEdge = false;
  }

  benchmark(): void {
    this.reset();
  }

  update(dt: number, input: InputFrame, k: CurvatureKnobs): void {
    this.k = k;
    this._time += dt;
    this._spaces = curvatures(k).map(spaceOfCurvature);
    this.watchDial(k);

    // A turn acts on the frame from the right, and so on the rotation of the pose.
    this.pose = { pos: this.pose.pos, rot: applyLook(this.pose.rot, input.look) };
    // The margin is for rounding: a viewer on the leash is not beyond it.
    if (this.leashed && this.distance > LEASH * (1 + 1e-9)) this.reelIn(dt);
    else this.fly(dt, flyTarget(input, k.speed));
    if (this.leashed) this.watchEdge();
    else this.atEdge = false;
  }

  /** The space the viewer flies in. */
  private get home(): ScaledSpace {
    return this._spaces[this._spaces.length - 1];
  }

  /** Side by side, one flight serves all spaces, and two of them go on for ever. */
  private get leashed(): boolean {
    return this._spaces.length > 1 || this.home.space.curvature !== 1;
  }

  private fly(dt: number, target: readonly number[]): void {
    const s = this.home;
    let f = this.frameIn(s);
    substeps(dt, SIM_STEP, (h) => {
      f = flyStep(s.space, s.unit, f, this.velocity, target, h);
    });
    this.pose = poseFromFrame(s, s.space.reorthonormalize(f));
    if (this.leashed && this.distance > LEASH) this.stopAtLeash();
  }

  /** On the leash the viewer slides along it: only their speed outward is taken away. */
  private stopAtLeash(): void {
    const { pos, rot } = this.pose;
    this.moveOutTo(LEASH);
    // Outward, in the viewer's own axes (right, up, forward). The pose's rotation is carried along
    // the line from the centre, which keeps the direction of that line.
    const d = Math.hypot(...pos);
    const along = (c: number): number =>
      (rot[4 * c] * pos[0] + rot[4 * c + 1] * pos[1] + rot[4 * c + 2] * pos[2]) / d;
    const out = [along(0), along(1), -along(2)];
    const v = this.velocity;
    const outward = Math.max(0, v[0] * out[0] + v[1] * out[1] + v[2] * out[2]);
    this.velocity = v.map((x, i) => x - outward * out[i]);
  }

  /**
   * Brings a viewer from beyond the leash back to it. It moves the pose and not a frame, because
   * far out in H³ the digits of a frame hold no place any more.
   */
  private reelIn(dt: number): void {
    this.velocity = [0, 0, 0];
    this.moveOutTo(Math.max(LEASH, this.distance * Math.exp(-REEL_RATE * dt)));
  }

  /** Moves the viewer to this distance (m) on their line from the centre. */
  private moveOutTo(distance: number): void {
    const { pos, rot } = this.pose;
    const s = distance / this.distance;
    this.pose = { pos: [pos[0] * s, pos[1] * s, pos[2] * s], rot };
  }

  private watchEdge(): void {
    const d = this.distance;
    if (d < LEASH - OFF_THE_EDGE) this.atEdge = false;
    else if (d >= LEASH * (1 - 1e-9) && !this.atEdge) {
      this.atEdge = true;
      this.news.push(
        "You can not fly further out here. In S³ alone (κ above 0) you can: straight on leads back.",
      );
    }
  }

  private watchDial({ kappa, layout }: CurvatureKnobs): void {
    if (kappa <= -0.9) this.seenEnds.neg = true;
    if (kappa >= 0.9) this.seenEnds.pos = true;
    if (this.seenEnds.neg && this.seenEnds.pos) {
      this.reached.push("sweep");
      this.seenEnds = { neg: kappa <= -0.9, pos: kappa >= 0.9 };
    }
    const compared = layout === "compare";
    if (compared && !this.compared) this.reached.push("compare");
    this.compared = compared;
  }

  achieved(): string[] {
    return this.reached.splice(0);
  }

  events(): string[] {
    return this.news.splice(0);
  }

  status(): string {
    return this.atEdge ? `${this.spaceName()} · at the edge` : this.spaceName();
  }

  private spaceName(): string {
    if (this.k.layout === "compare") return "H³ · E³ · S³ side by side";
    const { space, unit } = this._spaces[0];
    if (space.curvature === 0) return "κ = 0 · flat";
    const name = space.curvature > 0 ? "S³" : "H³";
    return `κ = ${this.k.kappa.toFixed(2)} · ${name}, R = ${unit.toFixed(1)} m`;
  }

  speed(): SpeedReadout {
    return travelReadout(Math.hypot(...this.velocity), this.k);
  }

  readonly poseVersion = 1;

  getPose(): string {
    return encodeNumbers(poseNumbers(this.pose));
  }

  setPose(pose: string): boolean {
    const xs = decodeNumbers(pose, 12);
    const given = xs && parsePose(xs);
    // In S³ no place is farther away than the antipode.
    const farthest = this.leashed ? LEASH : Math.PI * this.home.unit;
    if (!given || Math.hypot(...given.pos) > farthest * 1.01) return false;
    this.pose = given;
    this.velocity = [0, 0, 0];
    return true;
  }
}
