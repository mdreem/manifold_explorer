import { type Mat4, multiply } from "../../math/mat4";
import * as S3 from "../../math/s3";
import { parseFrame } from "../../math/space";
import { wrap } from "../../quotient/quotients";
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
import { CELL_KEYS, type Cell, buildCell } from "./cell";
import { CLOSED_KNOBS, type ClosedKnobs } from "./knobs";

/** Longest simulation step, in seconds. A frame is covered exactly, in steps no longer than this. */
const SIM_STEP = 1 / 120;

/** The start: behind the middle of the cell and looking at it, so that its hub is in view. */
function startIn({ quotient: { space }, inradius: d }: Cell): Mat4 {
  return multiply(space.translation(0, 0.12 * d, 0.55 * d), S3.axisRotation(2, 1, 0.12));
}

/** You, floating in a closed universe: through a wall, and back in through the one glued to it. */
export class ClosedSim implements Simulation<ClosedKnobs> {
  k: ClosedKnobs = defaultsOf(CLOSED_KNOBS);

  private _cell = buildCell(this.k);
  private _camera = startIn(this._cell);
  private velocity = [0, 0, 0];
  private _time = 0;
  private crossed = 0;
  private readonly news: string[] = [];
  private readonly reached: string[] = [];

  /** The universe; another object after a knob changed it. */
  get cell(): Cell {
    return this._cell;
  }
  /** Your eyes: a frame (right, up, back, position) within the cell. */
  get camera(): Mat4 {
    return this._camera;
  }
  /** Seconds since the start. */
  get time(): number {
    return this._time;
  }

  controls(): ControlSet {
    return FLY;
  }

  reset(): void {
    this._camera = startIn(this._cell);
    this.velocity = [0, 0, 0];
    this.crossed = 0;
  }

  benchmark(): void {
    this.reset();
  }

  update(dt: number, input: InputFrame, k: ClosedKnobs): void {
    const before = this.k;
    this.k = k;
    if (CELL_KEYS.some((key) => k[key] !== before[key])) {
      this._cell = buildCell(k);
      if (k.space !== before.space) this.reset();
      else this._camera = wrap(this._cell.quotient, this._camera).frame;
    }
    this._time += dt;
    const { quotient, unit } = this._cell;
    const { space } = quotient;
    let f = applyLook(this._camera, input.look);
    const target = flyTarget(input, k.speed);
    substeps(dt, SIM_STEP, (h) => {
      const next = flyStep(space, unit, f, this.velocity, target, h);
      if (next === f) return;
      f = wrap(quotient, next).frame;
      if (f !== next) this.crossedWall();
    });
    this._camera = space.reorthonormalize(f);
  }

  private crossedWall(): void {
    this.crossed++;
    if (this.crossed === 5) this.reached.push("five");
    // Every time, because a tour may come back to the step that waits for it.
    this.reached.push("wall");
    if (this.crossed > 1) return;
    this.news.push(
      this.k.space === "right-angled"
        ? "Through a mirror: you go on as your own mirror image. A real one would stop you."
        : "Through a wall: you came back in through the face glued to it.",
    );
  }

  status(): string {
    return `${this.crossed} ${this.crossed === 1 ? "wall" : "walls"} crossed`;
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
    return encodeNumbers(this._camera);
  }

  setPose(pose: string): boolean {
    const { quotient } = this._cell;
    const xs = decodeNumbers(pose, 16);
    const frame = xs && parseFrame(quotient.space, xs);
    if (!frame) return false;
    this._camera = wrap(quotient, frame).frame;
    this.velocity = [0, 0, 0];
    return true;
  }
}
