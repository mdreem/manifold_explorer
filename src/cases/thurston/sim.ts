import type { SpeedReadout } from "../../shell/case";
import { type ControlSet, FLY } from "../../shell/controls";
import type { InputFrame } from "../../shell/input";
import { defaultsOf } from "../../shell/knobs";
import {
  type Axes,
  type Vec3,
  cross3,
  easeVelocity,
  flyTarget,
  inAxes,
  lookAxes,
  norm3,
  orthonormalAxes,
  parseAxes,
} from "../../shell/motion";
import type { Simulation } from "../../shell/split-world";
import { substeps } from "../../shell/substeps";
import { decodeNumbers, encodeNumbers } from "../../shell/url-state";
import { type Lattice, nilLattice, solLattice, travel, wrap } from "../../thurston/geometry";
import { travelReadout } from "../speed-readout";
import { THURSTON_KNOBS, type ThurstonKnobs } from "./knobs";

/** Longest simulation step, in seconds. A frame is covered exactly, in steps no longer than this. */
const SIM_STEP = 1 / 60;
/** Units per second for each unit of the speed knob. */
const PACE = 0.6;
/** The challenge in Sol asks for so many cells. */
const SOL_CELLS = 3;
/** Links may place the ship at most so many boxes up or down. */
const FAR_UP = 8;

const latticeOf = ({ geom, cell }: ThurstonKnobs): Lattice =>
  geom === "nil" ? nilLattice(cell) : solLattice(cell);

/** The ball's radius: as asked for, but no larger than fits into the box, with room for the ship beside it. */
export const ballOf = (k: ThurstonKnobs): number =>
  Math.min(k.ball, 0.4 * k.cell, 0.4 * latticeOf(k).height);

/** A ship in a closed Nil or Sol manifold. It flies along geodesics, parallel to itself. */
export class ThurstonSim implements Simulation<ThurstonKnobs> {
  k: ThurstonKnobs = defaultsOf(THURSTON_KNOBS);

  private started = false;
  private _lattice = latticeOf(this.k);
  private _position!: Vec3;
  private _axes!: Axes;
  private velocity = [0, 0, 0];
  private _time = 0;
  /** Cells of Sol flown through since this space was chosen. */
  private solCells = 0;
  private readonly reached: string[] = [];

  constructor() {
    this.reset();
  }

  /** The geometry and how its box is glued. */
  get lattice(): Lattice {
    return this._lattice;
  }
  /** Where the ship is, in coordinates of the box. */
  get position(): Vec3 {
    return this._position;
  }
  /** Right, up and back in components of the frame e1, e2, e3 at the ship. */
  get axes(): Axes {
    return this._axes;
  }
  /** Seconds since the start. */
  get time(): number {
    return this._time;
  }

  controls(): ControlSet {
    return FLY;
  }

  /** Off to one side of the ball and a little above it, looking at it. */
  reset(): void {
    const c = 0.3 * this.k.cell;
    this._position = [c, -c, 0.4 * ballOf(this.k)];
    // Near the origin the frame is close to the coordinate axes, so this points at the ball.
    const back = norm3(this._position);
    const up = norm3(cross3(back, cross3([0, 0, 1], back)));
    this._axes = [cross3(up, back), up, back];
    this.velocity = [0, 0, 0];
  }

  benchmark(): void {
    this.reset();
  }

  update(dt: number, input: InputFrame, k: ThurstonKnobs): void {
    const before = this.k;
    this.k = k;
    if (!this.started || k.geom !== before.geom || k.cell !== before.cell) {
      this.started = true;
      this._lattice = latticeOf(k);
      this.reset();
      this.solCells = 0;
    }
    this._time += dt;
    this._axes = lookAxes(this._axes, input.look);
    const target = flyTarget(input, k.speed * PACE);
    substeps(dt, SIM_STEP, (h) => {
      easeVelocity(this.velocity, target, h);
      this.fly(h);
    });
  }

  private fly(h: number): void {
    const v = inAxes(this._axes, this.velocity);
    const speed = Math.hypot(...v);
    if (speed < 1e-4) return;
    const { lattice } = this;
    const start = { p: this._position, t: norm3(v), vs: this._axes };
    const { p, vs } = travel(lattice.g, start, speed * h);
    const wrapped = wrap(lattice, p);
    this._position = wrapped.p;
    if (wrapped.word.some((n) => n !== 0)) this.crossedCell();
    // Parallel transport keeps the axes orthonormal; this mops up the rounding.
    this._axes = orthonormalAxes(vs[1], vs[2]);
  }

  private crossedCell(): void {
    this.reached.push("cell");
    if (this.k.geom === "sol" && ++this.solCells === SOL_CELLS) this.reached.push("sol");
  }

  achieved(): string[] {
    return this.reached.splice(0);
  }

  status(): string {
    return this.k.geom === "nil" ? "Nil" : "Sol";
  }

  speed(): SpeedReadout {
    return travelReadout(Math.hypot(...this.velocity), this.k, { unit: "units/s" });
  }

  readonly poseVersion = 1;

  getPose(): string {
    return encodeNumbers([...this._position, ...this._axes.flat()]);
  }

  setPose(pose: string): boolean {
    const xs = decodeNumbers(pose, 12);
    const axes = xs && parseAxes(xs.slice(6, 9), xs.slice(9, 12));
    if (!axes) return false;
    // Far up in Sol lengths grow like e^z. No ship of ours gets there, as it stays in the box.
    if (Math.abs(xs[2]) > FAR_UP * this.lattice.height) return false;
    this._position = wrap(this.lattice, [xs[0], xs[1], xs[2]]).p;
    this._axes = axes;
    return true;
  }
}
