import { BALL, levels, potential } from "../../noise/field";
import type { SpeedReadout } from "../../shell/case";
import { type ControlSet, FLY_LINES } from "../../shell/controls";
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
import { lightSpeedReadout } from "../speed-readout";
import { NOISE_KNOBS, type NoiseKnobs } from "./knobs";
import { SIZE, cameraFrame, noiseOf } from "./scene";

/** Longest simulation step, in seconds. A frame is covered exactly, in steps no longer than this. */
const SIM_STEP = 1 / 240;
/** A ship this slow, as a share of its speed, stands still. */
const STANDS = 0.005;
/** No further out than this, and no nearer to the planet's ground. */
const MOST = 200;
const ABOVE = 0.1;

const START: Vec3 = [0, -21, 0];
const startAxes = (): Axes => orthonormalAxes([0, 0, 1], START);

/** What has a potential up to so much, in units of c², for the status line. */
const DEEP: readonly (readonly [number, string])[] = [
  [4e-6, "as at the surface of the Sun"],
  [6e-5, "as in clusters of galaxies"],
  [1e-3, "as at a white dwarf"],
  [0.05, "between a white dwarf and a neutron star"],
  [Infinity, "nearly as at a neutron star"],
];

/** 0.0063 as "6.3·10⁻³". */
function power(x: number): string {
  const e = Math.floor(Math.log10(x) + 1e-9);
  return `${(x / 10 ** e).toFixed(1)}·10⁻${"⁰¹²³⁴⁵⁶⁷⁸⁹"[-e]}`;
}

/** A ship in and around a ball of noisy space. Nothing here changes with time but the ship's place. */
export class NoiseSim implements Simulation<NoiseKnobs> {
  k: NoiseKnobs = defaultsOf(NOISE_KNOBS);

  private _at: Vec3 = START;
  private _axes: Axes = startAxes();
  /** Speed at which the keys shift the ship: right, up, forward. */
  private velocity = [0, 0, 0];
  private readonly wasReached = new Set<string>();
  private readonly reached: string[] = [];

  /** The camera's place. */
  get at(): Vec3 {
    return this._at;
  }
  /** Its axes: right, up, back. */
  get axes(): Axes {
    return this._axes;
  }
  /** Whether it is where the noise is. */
  get inside(): boolean {
    return Math.hypot(...this._at) < BALL;
  }

  controls(): ControlSet {
    return { mode: "ship", lines: FLY_LINES };
  }

  reset(): void {
    this.place(START, startAxes());
  }

  benchmark(): void {
    this.reset();
  }

  private place(at: Vec3, axes: Axes): void {
    this._at = at;
    this._axes = axes;
    this.velocity = [0, 0, 0];
    this.keepOut();
  }

  update(dt: number, input: InputFrame, k: NoiseKnobs): void {
    this.k = k;
    const [yaw, pitch, roll] = input.look;
    // Not turned means exactly the same axes, so that a view that holds still does so to the last digit.
    if (yaw || pitch || roll)
      this._axes = lookAxes(this._axes, [yaw / k.zoom, pitch / k.zoom, roll]);
    const target = flyTarget(input, k.speed);
    substeps(dt, SIM_STEP, (h) => {
      easeVelocity(this.velocity, target, h);
      // It would take seconds to stop altogether.
      const speed = Math.hypot(...this.velocity);
      if (!Math.hypot(...target) && speed < STANDS * k.speed) this.velocity = [0, 0, 0];
      const way = inAxes(this._axes, this.velocity);
      this._at = this._at.map((x, i) => x + h * way[i]) as Vec3;
    });
    this.keepOut();
    this.watch();
  }

  /** Keeps the ship out of the planet, and within sight of the ball. */
  private keepOut(): void {
    const { behind, distance } = this.k;
    const [x, y, z] = this._at;
    if (behind === "planet") {
      const from: Vec3 = [x, y - distance, z];
      const far = Math.hypot(...from);
      const least = SIZE.planet + ABOVE;
      if (far < least) {
        const [a, b, c] = far > 0 ? from.map((v) => (v * least) / far) : [0, -least, 0];
        this._at = [a, b + distance, c];
      }
    }
    const far = Math.hypot(...this._at);
    if (far > MOST) this._at = this._at.map((v) => (v * MOST) / far) as Vec3;
  }

  private watch(): void {
    const { k } = this;
    const [, y] = this._at;
    const now: Record<string, boolean> = {
      inside: this.inside && noiseOf(k).strength > 1e-3,
      wall: k.behind === "wall" && y > BALL / 2 && y < k.distance && this._axes[2][1] < -0.3,
      real: Math.abs(k.strength + 5) < 0.3 && k.zoom >= 50,
    };
    for (const [id, is] of Object.entries(now)) {
      if (is && !this.wasReached.has(id)) this.reached.push(id);
      if (is) this.wasReached.add(id);
      else this.wasReached.delete(id);
    }
  }

  status(): string {
    const { strength } = noiseOf(this.k);
    const where = this.inside ? "in the noise" : "outside the noise";
    if (strength === 0) return "Flat space";
    return `Φ ≈ ${power(strength)} c², ${DEEP.find(([most]) => strength < most)![1]} · ${where}`;
  }

  speed(): SpeedReadout {
    const { value } = potential(levels(noiseOf(this.k)), this._at);
    const shift = Math.hypot(...this.velocity);
    return lightSpeedReadout({
      gamma: cameraFrame(this)[0][3],
      own: "hovering",
      boost: this.k.beta,
      more: [
        ["Your clock against far away", `×${Math.exp(value).toFixed(3)}`],
        ...(shift > 0.05 ? [["Ship shifts by", `${shift.toFixed(1)} per s`] as const] : []),
      ],
    });
  }

  achieved(): string[] {
    return this.reached.splice(0);
  }

  readonly poseVersion = 1;

  getPose(): string {
    const [, up, back] = this._axes;
    return encodeNumbers([...this._at, ...up, ...back]);
  }

  setPose(pose: string): boolean {
    const xs = decodeNumbers(pose, 9);
    const axes = xs && parseAxes(xs.slice(3, 6), xs.slice(6, 9));
    if (!axes) return false;
    this.place([xs[0], xs[1], xs[2]], axes);
    return true;
  }
}
