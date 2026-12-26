import { bumpsOf } from "../../ground/knobs";
import type { WallPose } from "../../ground/sphere-wall";
import { Walk } from "../../ground/walk";
import { SPHERICAL, parseFrame } from "../../math/space";
import type { SpeedReadout } from "../../shell/case";
import type { ControlSet } from "../../shell/controls";
import type { InputFrame } from "../../shell/input";
import { defaultsOf } from "../../shell/knobs";
import { parseAxes } from "../../shell/motion";
import type { Simulation } from "../../shell/split-world";
import { decodeNumbers, encodeNumbers } from "../../shell/url-state";
import { travelReadout } from "../speed-readout";
import { WORLD_KNOBS, type WorldKnobs } from "./knobs";
import { type Land, START, type Tree, landOf, woodOn } from "./land";

type Shape = "bowl" | "flat" | "planet";

/** What the wall looks like from the inside, by its radius as a share of πR. */
export const shapeOf = (rho: number): Shape =>
  Math.abs(rho - 0.5) < 0.02 ? "flat" : rho < 0.5 ? "bowl" : "planet";

const madeFor = (k: WorldKnobs): string => [k.R, k.rho, k.houses, bumpsOf(k)].join("|");
const makeLand = (k: WorldKnobs): Land =>
  landOf({ R: k.R, rho: k.rho * Math.PI, houses: k.houses, bumps: bumpsOf(k) });

/** The wall of the sphere, you and the crowd on it. */
export class WorldSim implements Simulation<WorldKnobs> {
  k: WorldKnobs = defaultsOf(WORLD_KNOBS);

  private _land = makeLand(this.k);
  private _wood = woodOn(this._land, this.k.trees);
  readonly walk = new Walk<WallPose>({ ground: this._land.ground, unit: this.k.R, start: START });
  private readonly reached: string[] = [];
  /** The shape in the last update, if there was one. */
  private shape?: Shape;

  /** The ground and the houses; another object once they have changed. */
  get land(): Land {
    return this._land;
  }
  /** The trees; another object once they have changed. */
  get wood(): readonly Tree[] {
    return this._wood;
  }

  controls(): ControlSet {
    return this.walk.controls();
  }

  reset(): void {
    this.walk.reset();
  }

  benchmark(): void {
    this.walk.benchmark(this.k);
  }

  readonly poseVersion = 1;

  getPose(): string {
    const { flying, pose, height, pitch } = this.walk;
    if (flying) return encodeNumbers([1, ...flying, pitch]);
    return encodeNumbers([0, ...pose.u, ...pose.t, height, pitch]);
  }

  setPose(pose: string): boolean {
    const flight = decodeNumbers(pose, 18);
    if (flight?.[0] === 1) {
      const frame = parseFrame(SPHERICAL, flight.slice(1, 17));
      if (frame) this.walk.fly(frame, flight[17]);
      return frame !== undefined;
    }
    const place = decodeNumbers(pose, 9);
    if (place?.[0] !== 0) return false;
    // A place on the wall and a heading along it: two directions that are not parallel.
    const axes = parseAxes(place.slice(4, 7), place.slice(1, 4));
    if (!axes) return false;
    const [, t, u] = axes;
    this.walk.stand({ u, t, h: 0 }, place[7], place[8]);
    return true;
  }

  update(dt: number, input: InputFrame, k: WorldKnobs): void {
    const before = this.k;
    this.k = k;
    const reshaped = madeFor(k) !== madeFor(before);
    if (reshaped) {
      this._land = makeLand(k);
      this.walk.reshape({ ground: this._land.ground, unit: k.R, start: START });
    }
    if (reshaped || k.trees !== before.trees) this._wood = woodOn(this._land, k.trees);
    this.watchShape();
    const flew = this.walk.flying !== undefined;
    this.walk.update(dt, input, k);
    if (this.walk.flying && !flew) this.reached.push("flew");
  }

  status(): string {
    const { rho } = this.k;
    const where = this.walk.flying ? ` · ${this.walk.height.toFixed(0)} m up` : "";
    return `ρ = ${rho.toFixed(2)} πR · ${shapeOf(rho)}${where}`;
  }

  speed(): SpeedReadout {
    return travelReadout(this.walk.speed, this.k);
  }

  achieved(): string[] {
    return this.reached.splice(0);
  }

  /** Tells each time the ground becomes flat or a planet, so a tour's morph does not use it up. */
  private watchShape(): void {
    const shape = shapeOf(this.k.rho);
    if (this.shape !== undefined && shape !== this.shape && shape !== "bowl")
      this.reached.push(shape);
    this.shape = shape;
  }
}
