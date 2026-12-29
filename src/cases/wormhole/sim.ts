import { gammaOf } from "../../relativity/observer";
import type { V3 } from "../../relativity/worldline";
import type { SpeedReadout } from "../../shell/case";
import { type ControlSet, FLY, THRUSTERS } from "../../shell/controls";
import type { InputFrame } from "../../shell/input";
import { defaultsOf } from "../../shell/knobs";
import {
  FLY_BOOST,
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
import { type Flight, TOP_GAMMA, fly, turnTo } from "../../wormhole/flight";
import { type Shape, type Ship, move, radius } from "../../wormhole/geometry";
import { lightRow, lightSpeedReadout, travelReadout } from "../speed-readout";
import { WORMHOLE_KNOBS, type WormholeKnobs } from "./knobs";
import { boostDirection, shapeOf } from "./scene";

/** Longest simulation step, in seconds. A frame is covered exactly, in steps no longer than this. */
const SIM_STEP = 1 / 60;
/** Top flight speed far out, in units of (throat radius + half-length) per second. */
const MAX_SCALE = 3;
/** Proper acceleration per unit of the thrust knob: at 0.3 it takes 9 units of time to reach 0.99 c. */
const THRUST_UNIT = 0.3;
const AT_REST: V3 = [0, 0, 0];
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

/**
 * A ship in a wormhole. It either moves at the speed that the keys ask for, which has no effect on
 * the picture, or flies for real: the keys fire its engine and it keeps its speed.
 */
export class WormholeSim implements Simulation<WormholeKnobs> {
  k: WormholeKnobs = defaultsOf(WORMHOLE_KNOBS);

  private started = false;
  private _ship = startOf(shapeOf(this.k));
  /** Looking around: how fast the keys move you, along right, up and forward. */
  private easing = [0, 0, 0];
  private _velocity = AT_REST;
  /** The top speed has been explained, until the ship is slower again. */
  private toldTop = false;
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
  /** In real flight, its velocity along its right, up and back, in units of c. Else none. */
  get velocity(): V3 {
    return this._velocity;
  }
  /** Seconds since the start, by the clocks that the ship passes. */
  get time(): number {
    return this._time;
  }
  /** Where the ship was, for the map. */
  get trail(): readonly TrailPoint[] {
    return this._trail;
  }

  controls(): ControlSet {
    return this.k.flight === "real" ? THRUSTERS : FLY;
  }

  reset(): void {
    this.place(startOf(shapeOf(this.k)));
    this._trail = [];
  }

  private place(ship: Ship, velocity = AT_REST): void {
    this._ship = ship;
    this._velocity = velocity;
    this.easing = [0, 0, 0];
    this.side = sideOf(ship.l);
    this.nearFrom = undefined;
  }

  benchmark(): void {
    this.reset();
  }

  update(dt: number, input: InputFrame, k: WormholeKnobs): void {
    const before = this.k;
    this.k = k;
    if (!this.started) {
      this.started = true;
      this.reset();
    } else if (k.flight !== before.flight) this.place(this._ship);
    const s = shapeOf(k);
    if (k.flight === "real") this.flyForReal(s, dt, input);
    else this.lookAround(s, dt, input);
    this.watchSide(s);
    this.leaveTrail(dt);
  }

  private flyForReal(s: Shape, dt: number, input: InputFrame): void {
    const { speed, timeScale } = this.k;
    const [right, up, forward] = input.move;
    const way: V3 = [right, up, -forward];
    const thrust = THRUST_UNIT * speed * (input.boost ? FLY_BOOST : 1);
    let flight: Flight = { ship: this._ship, velocity: this._velocity };
    flight = turnTo(flight, lookAxes(this._ship.axes, input.look));
    substeps(dt, SIM_STEP, (h) => {
      flight = fly(s, flight, way, thrust, h * timeScale);
      this._time += h * timeScale * gammaOf(flight.velocity);
    });
    this._ship = flight.ship;
    this._velocity = flight.velocity;
    this.watchSpeed();
  }

  private watchSpeed(): void {
    const gamma = gammaOf(this._velocity);
    if (gamma < 0.5 * TOP_GAMMA) this.toldTop = false;
    // The last push that fits can end a little below the top.
    if (this.toldTop || gamma < 0.9 * TOP_GAMMA) return;
    this.toldTop = true;
    this.news.push(
      `The engine cuts out here, at γ = ${TOP_GAMMA}. A real one could go on for ever and still not reach light speed. To slow down, push the other way.`,
    );
  }

  private lookAround(s: Shape, dt: number, input: InputFrame): void {
    this._time += dt;
    this._ship = { ...this._ship, axes: lookAxes(this._ship.axes, input.look) };
    const target = flyTarget(input, this.k.speed);
    substeps(dt, SIM_STEP, (h) => {
      easeVelocity(this.easing, target, h);
      const v = inAxes(this._ship.axes, this.easing);
      const speed = Math.hypot(...v);
      if (speed < 1e-4) return;
      this.pace = paceAt(s, this._ship.l);
      this._ship = move(s, this._ship, norm3(v), speed * h * this.pace);
    });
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
        this.reached.push("swung");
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
    if (k.flight === "real") {
      return lightSpeedReadout({
        gamma: gammaOf(this._velocity),
        own: "",
        boost: 0,
        more: k.doppler ? [lightRow(this._velocity)] : [],
      });
    }
    return travelReadout(this.pace * Math.hypot(...this.easing), k, {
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
    const place = [l, ...n, ...axes.flat()];
    if (this.k.flight !== "real") return encodeNumbers(place);
    // As γv: rounding v itself would change a speed near that of light too much.
    const gamma = gammaOf(this._velocity);
    return encodeNumbers([...place, ...this._velocity.map((x) => gamma * x)]);
  }

  setPose(pose: string): boolean {
    // Links from before real flight, and those from looking around, have no velocity.
    const xs = decodeNumbers(pose, 13) ?? decodeNumbers(pose, 16);
    const axes = xs && parseAxes(xs.slice(7, 10), xs.slice(10, 13));
    if (!axes) return false;
    const n: Vec3 = [xs[1], xs[2], xs[3]];
    const length = Math.hypot(...n);
    if (!(length > 0) || !Number.isFinite(length)) return false;
    this.place({ l: xs[0], n: norm3(n), axes }, this.velocityFrom(xs.slice(13)));
    // The ship did not fly here.
    this._trail = [];
    return true;
  }

  /** The velocity that a link's γv stands for, no faster than the engine gets. */
  private velocityFrom([x = 0, y = 0, z = 0]: readonly number[]): V3 {
    const u = Math.hypot(x, y, z);
    if (this.k.flight !== "real" || !(u > 0)) return AT_REST;
    const beta = Math.min(u / Math.hypot(1, u), Math.sqrt(1 - 1 / TOP_GAMMA ** 2));
    return [(x / u) * beta, (y / u) * beta, (z / u) * beta];
  }
}
