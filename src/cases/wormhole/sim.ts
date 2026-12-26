import type { SpeedReadout } from "../../shell/case";
import { type ControlSet, FLY } from "../../shell/controls";
import type { InputFrame } from "../../shell/input";
import { defaultsOf } from "../../shell/knobs";
import {
  type Vec3,
  cross3,
  easeVelocity,
  flyTarget,
  inAxes,
  lookAxes,
  norm3,
  parseAxes,
} from "../../shell/motion";
import type { Simulation } from "../../shell/split-world";
import { substeps } from "../../shell/substeps";
import { decodeNumbers, encodeNumbers } from "../../shell/url-state";
import { type Shape, type Ship, move, radius } from "../../wormhole/geometry";
import { travelReadout } from "../speed-readout";
import { WORMHOLE_KNOBS, type WormholeKnobs } from "./knobs";
import { boostDirection, shapeOf } from "./scene";

/** Longest simulation step, in seconds. A frame is covered exactly, in steps no longer than this. */
const SIM_STEP = 1 / 60;
/** Top flight speed far out, in units of (throat radius + half-length) per second. */
const MAX_SCALE = 3;
/** The trail on the map: a point every so many seconds, and how many. */
const TRAIL = { every: 0.1, most: 400 } as const;

type Side = "home" | "far";
const sideOf = (l: number): Side => (l >= 0 ? "home" : "far");

/** A point of the ship's path: its ℓ and its direction from the throat's centre. */
export interface TrailPoint {
  readonly l: number;
  readonly n: Vec3;
}

/** The start: six throat radii out in the home universe, looking at the throat. */
function startOf(s: Shape): Ship {
  const back: Vec3 = [1, 0, 0];
  const up: Vec3 = [0, 0, 1];
  return { l: 6 * s.rho + s.a, n: [1, 0, 0], axes: [cross3(up, back), up, back] };
}

/**
 * Units of ℓ per second at velocity 1: a throat radius, or a quarter of the local radius far out.
 * Capped, because a quarter of r grows exponentially once you head out, and an empty sky shows
 * no motion at all, so you would race off with nothing to see.
 */
const paceAt = (s: Shape, l: number): number =>
  Math.max(s.rho, Math.min(0.25 * radius(s, l)[0], MAX_SCALE * (s.rho + s.a)));

/** A ship that flies along the spatial geodesics of a wormhole. */
export class WormholeSim implements Simulation<WormholeKnobs> {
  k: WormholeKnobs = defaultsOf(WORMHOLE_KNOBS);

  private started = false;
  private _ship = startOf(shapeOf(this.k));
  private velocity = [0, 0, 0];
  private pace = 0;
  private _time = 0;
  private _trail: TrailPoint[] = [];
  private trailClock = 0;
  private side: Side = "home";
  /** The side the ship was on when it came near the throat, until it leaves or crosses. */
  private nearFrom?: Side | "crossed";
  private readonly news: string[] = [];
  private readonly reached: string[] = [];

  /** Its ℓ, its direction from the throat's centre and its axes. */
  get ship(): Ship {
    return this._ship;
  }
  /** Seconds since the start. */
  get time(): number {
    return this._time;
  }
  /** Where the ship was, for the map. */
  get trail(): readonly TrailPoint[] {
    return this._trail;
  }

  controls(): ControlSet {
    return FLY;
  }

  reset(): void {
    this.place(startOf(shapeOf(this.k)));
    this._trail = [];
  }

  /** Puts the ship somewhere, at rest. */
  private place(ship: Ship): void {
    this._ship = ship;
    this.velocity = [0, 0, 0];
    this.side = sideOf(ship.l);
    this.nearFrom = undefined;
  }

  benchmark(): void {
    this.reset();
  }

  update(dt: number, input: InputFrame, k: WormholeKnobs): void {
    this.k = k;
    if (!this.started) {
      this.started = true;
      this.reset();
    }
    this._time += dt;
    this._ship = { ...this._ship, axes: lookAxes(this._ship.axes, input.look) };
    const target = flyTarget(input, k.speed);
    const s = shapeOf(k);
    substeps(dt, SIM_STEP, (h) => {
      easeVelocity(this.velocity, target, h);
      const v = inAxes(this._ship.axes, this.velocity);
      const speed = Math.hypot(...v);
      if (speed < 1e-4) return;
      this.pace = paceAt(s, this._ship.l);
      this._ship = move(s, this._ship, norm3(v), speed * h * this.pace);
    });
    this.watchSide(s);
    this.leaveTrail(dt);
  }

  private leaveTrail(dt: number): void {
    this.trailClock += dt;
    if (this.trailClock <= TRAIL.every) return;
    this.trailClock = 0;
    this._trail.push({ l: this._ship.l, n: this._ship.n });
    if (this._trail.length > TRAIL.most) this._trail.shift();
  }

  private watchSide(s: Shape): void {
    const { l } = this._ship;
    const side = sideOf(l);
    // Within one throat radius of the mouth: remember the side, to notice a swing-around.
    if (Math.abs(l) < s.a + s.rho) this.nearFrom ??= this.side;
    if (Math.abs(l) > s.a + 3 * s.rho && this.nearFrom !== undefined) {
      if (this.nearFrom === side) {
        this.news.push(
          "You swung around the throat instead of through it. Only paths aimed close enough to its centre (b = r·sin α below ρ) get through: the narrower the throat, the more exactly you must aim.",
        );
      }
      this.nearFrom = undefined;
    }
    if (side === this.side) return;
    this.side = side;
    // Not a swing-around, whichever way it leaves the mouth.
    this.nearFrom = "crossed";
    this.reached.push(side === "far" ? "through" : "back");
    this.news.push(
      side === "far"
        ? "Through the throat: this is the other universe. Look back at the one you left."
        : "Back through the throat, in your home universe.",
    );
  }

  status(): string {
    const { l } = this._ship;
    return `${Math.abs(l).toFixed(2)} from the throat · ${sideOf(l)} side`;
  }

  speed(): SpeedReadout {
    const { k } = this;
    return travelReadout(this.pace * Math.hypot(...this.velocity), k, {
      unit: "units/s",
      view: boostDirection(k, this._ship).map((x) => k.beta * x) as Vec3,
    });
  }

  achieved(): string[] {
    return this.reached.splice(0);
  }

  events(): string[] {
    return this.news.splice(0);
  }

  readonly poseVersion = 1;

  getPose(): string {
    const { l, n, axes } = this._ship;
    return encodeNumbers([l, ...n, ...axes.flat()]);
  }

  setPose(pose: string): boolean {
    const xs = decodeNumbers(pose, 13);
    const axes = xs && parseAxes(xs.slice(7, 10), xs.slice(10, 13));
    if (!axes) return false;
    const n: Vec3 = [xs[1], xs[2], xs[3]];
    const length = Math.hypot(...n);
    if (!(length > 0) || !Number.isFinite(length)) return false;
    this.place({ l: xs[0], n: norm3(n), axes });
    return true;
  }
}
