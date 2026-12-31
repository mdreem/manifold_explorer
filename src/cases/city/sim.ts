import { type LightState, lightState } from "../../city/traffic";
import { PITCH } from "../../city/street";
import { EYE, keepOut } from "../../city/walk";
import { type Axes3, gammaOf, lineAboard, passerBy } from "../../relativity/observer";
import type { LightBoost } from "../../math/boost";
import type { V3 } from "../../relativity/worldline";
import type { SpeedReadout } from "../../shell/case";
import { type ControlSet, FLY_LINES } from "../../shell/controls";
import { substeps } from "../../shell/substeps";
import type { InputFrame } from "../../shell/input";
import { defaultsOf } from "../../shell/knobs";
import { easeVelocity } from "../../shell/motion";
import type { Simulation } from "../../shell/split-world";
import { decodeNumbers, encodeNumbers } from "../../shell/url-state";
import { clockText } from "../../city/clock";
import { cityReadout } from "../speed-readout";
import { CITY_KNOBS, type CityKnobs } from "./knobs";
import { Twins } from "./twins";

/** Average pace of the people (m/s). */
export const PACE = 1.35;
/** Before a crossing with a red light, looking north. */
const START = { at: [PITCH / 2, EYE, 53], yaw: 0, pitch: 0.06 } as const;
/** Metres the cars have driven at the start. */
const DRIVEN = 9;
/** How far up and down you can look (rad). */
const STEEPEST = 1.5;

const DRIVING: ControlSet = {
  mode: "walk",
  lines: [
    { actions: ["forward", "left", "back", "right"], label: "move along the street" },
    { pointer: true, label: "look" },
    { actions: ["boost"], label: "faster" },
    { actions: ["toggleFly"], label: "take off" },
  ],
};
const FLYING: ControlSet = {
  mode: "fly",
  lines: [
    ...FLY_LINES.filter((l) => !l.actions?.includes("rollLeft")),
    { actions: ["toggleFly"], label: "land" },
  ],
};

const TRAVELLING: ControlSet = {
  mode: "walk",
  lines: [{ pointer: true, label: "look" }],
};

/** The camera's axes in the city: right, up and back. */
export type CameraAxes = Axes3;

/** The observer whose view is drawn. */
export interface CityObserver {
  readonly axes: CameraAxes;
  /** Their velocity through the city, along those axes. */
  readonly velocity: V3;
  readonly boost: LightBoost;
}

/** A direction in the city, along the camera's axes. */
export const alongAxes = (axes: CameraAxes, v: V3): V3 =>
  axes.map((a) => a[0] * v[0] + a[1] * v[1] + a[2] * v[2]) as unknown as V3;

const steep = (pitch: number): number => Math.max(-STEEPEST, Math.min(STEEPEST, pitch));

/** You in the city, and how far everyone else has come. */
export class CitySim implements Simulation<CityKnobs> {
  k: CityKnobs = defaultsOf(CITY_KNOBS);

  private _eye: V3 = START.at;
  private _yaw: number = START.yaw;
  private pitch: number = START.pitch;
  private flying = false;
  /** Rapidity along right, up and forward, eased: speed is its tanh. */
  private rapidity = [0, 0, 0];
  private _driven = DRIVEN;
  private _walked = 0;
  private readonly reached: string[] = [];
  private readonly trip = new Twins();

  /** Where your eyes are: metres east, up and south. */
  get eye(): V3 {
    return this._eye;
  }
  /** Your heading, clockwise from north. */
  get yaw(): number {
    return this._yaw;
  }
  /** Metres that every car has driven. */
  get driven(): number {
    return this._driven;
  }
  /** Metres that an average person has walked. */
  get walked(): number {
    return this._walked;
  }

  /** The twins' trip, if it is on: then it moves you. */
  get twins(): Twins | undefined {
    return this.k.twins === "off" ? undefined : this.trip;
  }

  controls(): ControlSet {
    if (this.twins) return TRAVELLING;
    return this.flying ? FLYING : DRIVING;
  }

  reset(): void {
    this._eye = START.at;
    this._yaw = START.yaw;
    this.pitch = START.pitch;
    this.flying = false;
    this.rapidity = [0, 0, 0];
    if (this.twins) this.part();
  }

  /** The twins are together again, about to part. */
  private part(): void {
    this.trip.restart();
    this.pitch = 0.12;
    this.watch();
  }

  /** Turns you to the other twin. */
  private watch(): void {
    this._yaw = this.trip.seat === "travel" ? Math.PI : 0.15;
    this._eye = this.trip.eye;
  }

  onButton(key: string): void {
    if (key === "part" && this.twins) this.part();
  }

  benchmark(): void {
    this.reset();
    this._driven = DRIVEN;
    this._walked = 0;
  }

  readonly poseVersion = 1;

  getPose(): string {
    return encodeNumbers([
      ...this._eye,
      this._yaw,
      this.pitch,
      this.flying ? 1 : 0,
      this._driven % PITCH,
      ...(this.twins ? [this.trip.home] : []),
    ]);
  }

  setPose(pose: string): boolean {
    // On the twins' trip there is one more: the time of home's clocks.
    const xs = decodeNumbers(pose, 7) ?? decodeNumbers(pose, 8);
    if (!xs) return false;
    this._eye = keepOut([xs[0], xs[1], xs[2]]);
    this._yaw = xs[3];
    this.pitch = steep(xs[4]);
    this.flying = xs[5] === 1;
    this._driven = xs[6];
    this._walked = 0;
    this.rapidity = [0, 0, 0];
    if (this.twins) {
      if (xs.length > 7) this.trip.goTo(xs[7]);
      this.flying = false;
      this._eye = this.trip.eye;
    }
    return true;
  }

  axes(): CameraAxes {
    const [cy, sy] = [Math.cos(this._yaw), Math.sin(this._yaw)];
    const [cp, sp] = [Math.cos(this.pitch), Math.sin(this.pitch)];
    return [
      [cy, 0, sy],
      [-sy * sp, cp, cy * sp],
      [-sy * cp, -sp, cy * cp],
    ];
  }

  /** Your own velocity through the city (units of c), along the city's axes. */
  ownVelocity(): V3 {
    if (this.twins) return this.trip.velocity;
    const eta = Math.hypot(...this.rapidity);
    if (eta < 1e-6) return [0, 0, 0];
    const [r, u, f] = this.rapidity.map((x) => (x * Math.tanh(eta)) / eta);
    const [cy, sy] = [Math.cos(this._yaw), Math.sin(this._yaw)];
    if (!this.flying) return [r * cy + f * sy, 0, r * sy - f * cy];
    const [right, up, back] = this.axes();
    return [0, 1, 2].map((i) => r * right[i] + u * up[i] - f * back[i]) as unknown as V3;
  }

  /** The observer: someone who passes you with the boost and holds their camera like yours. */
  observer(): CityObserver {
    const yours = this.axes();
    const own = alongAxes(yours, this.ownVelocity());
    const direction: V3 =
      this.k.boostDir === "north" ? lineAboard(own, alongAxes(yours, [0, 0, -1])) : [0, 0, -1];
    const { velocity, boost, turned } = passerBy(own, direction, this.k.beta);
    const axes = turned.map((t) =>
      [0, 1, 2].map((i) => t[0] * yours[0][i] + t[1] * yours[1][i] + t[2] * yours[2][i]),
    ) as unknown as CameraAxes;
    return { axes, velocity, boost };
  }

  /** What the signals for traffic along x or z showed when light left that has come `ago` metres. */
  light(along: "x" | "z", ago: number): LightState {
    return lightState(along, this._driven - this.k.traffic * ago);
  }

  update(dt: number, input: InputFrame, k: CityKnobs): void {
    const seat = this.k.twins;
    this.k = k;
    this.trip.follow(k);
    if (this.twins) {
      if (seat === "off") {
        this.flying = false;
        this.rapidity = [0, 0, 0];
        this.part();
      } else if (seat !== k.twins) this.watch();
      this.travel(dt * k.timeScale, input);
      return;
    }
    if (input.actions.has("toggleFly")) {
      this.flying = !this.flying;
      if (this.flying) this.reached.push("flew");
    }
    this._yaw += input.look[0];
    this.pitch = steep(this.pitch + input.look[1]);
    // Shift doubles the rapidity, the measure of speed that adds up.
    const top = Math.atanh(k.speed) * (input.boost ? 2 : 1);
    const [r, u, f] = input.move;
    const way = [r, this.flying ? u : 0, f];
    // Two keys at once are no faster than one.
    const target = way.map((x) => (x * top) / Math.max(1, Math.hypot(...way)));
    substeps(dt, 1 / 60, (h) => {
      easeVelocity(this.rapidity, target, h);
      const v = this.ownVelocity();
      // `h` passes on your own clock; the city's clock runs faster by γ.
      const passed = h * gammaOf(v);
      const to = this._eye.map((x, i) => x + v[i] * k.c * passed) as unknown as V3;
      this._eye = keepOut(this.flying ? to : [to[0], landing(to[1], h), to[2]]);
      this._driven += k.traffic * k.c * passed;
      this._walked += PACE * passed;
    });
    if (Math.hypot(...this.observer().velocity) >= 0.9) this.reached.push("fast");
  }

  /** The same on the twins' trip, on which you only look round. */
  private travel(seconds: number, input: InputFrame): void {
    this._yaw += input.look[0];
    this.pitch = steep(this.pitch + input.look[1]);
    const passed = this.trip.advance(seconds);
    this._eye = this.trip.eye;
    this._driven += this.k.traffic * this.k.c * passed;
    this._walked += PACE * passed;
    this.reached.push(...this.trip.achieved());
  }

  status(): string {
    if (this.twins) return `Your clock: ${clockText(this.trip.readings().own)} s`;
    if (this.flying) return `Flying, ${this._eye[1].toFixed(0)} m up`;
    return Math.hypot(...this.ownVelocity()) < 0.005 ? "Standing still" : "Walking";
  }

  speed(): SpeedReadout {
    const { beta, c, doppler, aberration } = this.k;
    const own = this.ownVelocity();
    return cityReadout(own, this.observer().velocity, beta, c, { doppler, aberration });
  }

  achieved(): string[] {
    return this.reached.splice(0);
  }
}

/** Sinks back to eye height after a flight. */
function landing(y: number, h: number): number {
  return EYE + (y - EYE) * Math.exp(-3 * h);
}
