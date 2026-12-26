import { type Mat4, identity } from "../../math/mat4";
import { FLAT, type ScaledSpace, parseFrame, spaceOfCurvature } from "../../math/space";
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
import { type CanonicalPose, curvatureOf, frameFromPose, poseFromFrame } from "./pose";

/** Longest simulation step, in seconds. A frame is covered exactly, in steps no longer than this. */
const SIM_STEP = 1 / 120;
/** The viewer stays within this distance (m) of the centre, so every pane shows the grid. */
export const LEASH = 9;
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
  private readonly reached: string[] = [];

  /** The space in each pane, from left to right. */
  get spaces(): readonly ScaledSpace[] {
    return this._spaces;
  }
  /** Seconds since the start. */
  get time(): number {
    return this._time;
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
  }

  benchmark(): void {
    this.reset();
  }

  update(dt: number, input: InputFrame, k: CurvatureKnobs): void {
    this.k = k;
    this._time += dt;
    this._spaces = curvatures(k).map(spaceOfCurvature);
    this.watchDial(k);

    const s = this._spaces[this._spaces.length - 1];
    let f = applyLook(this.frameIn(s), input.look);
    const target = flyTarget(input, k.speed);
    substeps(dt, SIM_STEP, (h) => {
      f = flyStep(s.space, s.unit, f, this.velocity, target, h);
    });
    this.moveTo(poseFromFrame(s, s.space.reorthonormalize(f)));
  }

  /** At the leash the viewer stops, and so stays inside the grid in every pane. */
  private moveTo({ pos, rot }: CanonicalPose): void {
    const d = Math.hypot(...pos);
    const [x, y, z] = pos;
    const s = LEASH / d;
    this.pose = d > LEASH ? { pos: [x * s, y * s, z * s], rot } : { pos, rot };
    if (d > LEASH) this.velocity = [0, 0, 0];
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

  status(): string {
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
    const { pos, rot: r } = this.pose;
    return encodeNumbers([...pos, r[0], r[1], r[2], r[4], r[5], r[6], r[8], r[9], r[10]]);
  }

  setPose(pose: string): boolean {
    const xs = decodeNumbers(pose, 12);
    if (!xs) return false;
    const [x, y, z, ...m] = xs;
    if (Math.hypot(x, y, z) > LEASH * 1.01) return false;
    const given = identity();
    for (let i = 0; i < 3; i++) given.set(m.slice(3 * i, 3 * i + 3), 4 * i);
    const rot = parseFrame(FLAT, given);
    if (!rot) return false;
    this.pose = { pos: [x, y, z], rot };
    this.velocity = [0, 0, 0];
    return true;
  }
}
