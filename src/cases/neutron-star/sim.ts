import { lorentzFactor, speedText } from "../../math/boost";
import {
  ISCO,
  LIGHT_RING,
  hoverG,
  kmOf,
  orbitRate,
  orbitSpeed,
  secondsOf,
  visibleShare,
} from "../../neutron/star";
import type { SpeedReadout } from "../../shell/case";
import { type ControlSet, FLY } from "../../shell/controls";
import type { InputFrame } from "../../shell/input";
import { defaultsOf } from "../../shell/knobs";
import {
  type Axes,
  type Vec3,
  cross3,
  dot3,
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
import { lightSpeedReadout } from "../speed-readout";
import { STAR_KNOBS, type StarKnobs } from "./knobs";
import { cameraFrame, orbitWay, radiusOf } from "./scene";

/** Longest simulation step, in seconds. A frame is covered exactly, in steps no longer than this. */
const SIM_STEP = 1 / 120;
/** Where you start: this far from the centre (km), and this far from the axis. */
const START = { km: 50, colatitude: (72 * Math.PI) / 180 } as const;
/** The camera's height above the ground is at least this share of the radius: about 25 m. */
const EYE_HEIGHT = 0.002;
/** Heights, as shares of the radius: below the first the camera turns with the vertical, above the second not at all. */
const LEVEL = [0.1, 0.4] as const;
/** You can not go further away than this (km). */
const FARTHEST = 5000;
/** A free orbit this close to the light ring (in units of the mass) would need nearly the speed of light. */
const CLOSEST_ORBIT = LIGHT_RING + 0.05;

/** An orbit closer than this (in units of the mass) counts as a close one. */
const CLOSE_ORBIT = 12;

const TURN = 2 * Math.PI;

/** v turned about the unit vector `axis`. */
function turnAbout(axis: Vec3, v: Vec3, angle: number): Vec3 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const along = dot3(axis, v) * (1 - c);
  const side = cross3(axis, v);
  return v.map((x, i) => c * x + s * side[i] + along * axis[i]) as Vec3;
}

/** A turning neutron star and a camera near it, which hovers or goes round freely. */
export class StarSim implements Simulation<StarKnobs> {
  k: StarKnobs = defaultsOf(STAR_KNOBS);

  private _at!: Vec3;
  private _axes!: Axes;
  private _way?: Vec3;
  private _turned = 0;
  private velocity = [0, 0, 0];
  private started = false;
  private landed = false;
  private toldClose = false;
  private seen = { key: "", share: 0 };
  private readonly news: string[] = [];
  private readonly reached: string[] = [];

  constructor() {
    this.reset();
  }

  /** The camera's place from the star's centre (km), with the star's axis along z. */
  get at(): Vec3 {
    return this._at;
  }
  /** Its axes: right, up, back. */
  get axes(): Axes {
    return this._axes;
  }
  /** The direction in which it goes round freely, if it does. */
  get way(): Vec3 | undefined {
    return this._way;
  }
  /** How far the star has turned (rad). */
  get turned(): number {
    return this._turned;
  }

  controls(): ControlSet {
    return FLY;
  }

  reset(): void {
    const { km, colatitude } = START;
    this._at = [km * Math.sin(colatitude), 0, km * Math.cos(colatitude)];
    this._axes = orthonormalAxes([0, 0, 1], this._at);
    this.velocity = [0, 0, 0];
    this.landed = false;
    this._way = undefined;
    this.goRound(0);
  }

  benchmark(): void {
    this._turned = 0;
    this.reset();
  }

  /** Distance from the centre in units of the star's mass. */
  private distance(): number {
    return Math.hypot(...this._at) / kmOf(this.k.mass);
  }

  update(dt: number, input: InputFrame, k: StarKnobs): void {
    const before = this.k;
    this.k = k;
    if (k.ride !== before.ride) {
      this._way = undefined;
      this.goRound(0);
    }
    this._axes = lookAxes(this._axes, input.look);
    const target = flyTarget(input, k.speed);
    substeps(dt, SIM_STEP, (h) => {
      easeVelocity(this.velocity, target, h);
      const own = inAxes(this._axes, this.velocity);
      const from = this._at;
      this._at = from.map((x, i) => x + h * own[i]) as Vec3;
      this.stayOutside();
      this.keepLevel(from);
      // Time far away, in seconds: slow motion.
      const passed = h * k.slowMotion * 1e-6;
      this._turned = (this._turned + TURN * k.spin * passed) % TURN;
      this.goRound(passed / secondsOf(k.mass));
    });
    // A link may start without bending: that is no choice of yours.
    if (this.started && before.bending && !k.bending) this.reach("flat");
    this.started = true;
  }

  /** Carries the camera along its orbit, if it rides one, for this long in units of the star's mass. */
  private goRound(time: number): void {
    if (this.k.ride !== "orbit") return;
    const r = this.distance();
    if (r < CLOSEST_ORBIT) {
      this._way = undefined;
      if (!this.toldClose)
        this.news.push(
          "No free orbit is possible this close: it would take the speed of light. You hover here.",
        );
      this.toldClose = true;
      return;
    }
    this.toldClose = false;
    // Your own moves can tilt the orbit.
    const way = orbitWay(this._at, this._way ?? this._axes[0]);
    const axis = norm3(cross3(this._at, way));
    const angle = orbitRate(r) * time;
    this._at = turnAbout(axis, this._at, angle);
    this._way = turnAbout(axis, way, angle);
    this.turnView(axis, angle);
    if (r < CLOSE_ORBIT && time > 0) this.reach("orbit");
  }

  /**
   * Close to the ground the camera turns with the vertical as it moves, so that the horizon stays where it is
   * in the picture. Higher up it keeps its directions in space.
   */
  private keepLevel(from: Vec3): void {
    const height = Math.hypot(...this._at) / this.k.radius - 1;
    const share = Math.min(1, Math.max(0, (LEVEL[1] - height) / (LEVEL[1] - LEVEL[0])));
    const [a, b] = [norm3(from), norm3(this._at)];
    const axis = cross3(a, b);
    const sin = Math.hypot(...axis);
    if (share === 0 || sin < 1e-12) return;
    const angle = share * Math.atan2(sin, dot3(a, b));
    this.turnView(norm3(axis), angle);
  }

  private turnView(axis: Vec3, angle: number): void {
    const [, up, back] = this._axes;
    this._axes = orthonormalAxes(turnAbout(axis, up, angle), turnAbout(axis, back, angle));
  }

  private reach(id: string): void {
    if (!this.reached.includes(id)) this.reached.push(id);
  }

  /** The ground stops you, also when the star grows under you. */
  private stayOutside(): void {
    const r = Math.hypot(...this._at);
    const lowest = this.k.radius * (1 + EYE_HEIGHT);
    const to = Math.min(FARTHEST, Math.max(lowest, r));
    if (to !== r) this._at = this._at.map((x) => (x * to) / r) as Vec3;
    if (r > lowest * 1.05) this.landed = false;
    if (r > lowest || this.landed) return;
    this.landed = true;
    this.reach("land");
    this.news.push(
      `You are on the ground, where you would weigh ${gText(hoverG(this.distance(), this.k.mass))} times as much as on Earth. Look at the horizon.`,
    );
  }

  /** How much of the star can be seen from here, without its turn. Worked out only when it changes. */
  private share(): number {
    const { k } = this;
    const r = this.distance();
    const key = [r.toFixed(3), k.radius, k.mass, k.bending].join("|");
    if (key !== this.seen.key) {
      const radius = radiusOf(k);
      const share = k.bending ? visibleShare(radius, r) : (1 - radius / r) / 2;
      this.seen = { key, share };
    }
    return this.seen.share;
  }

  status(): string {
    const height = Math.hypot(...this._at) - this.k.radius;
    const where = height < 1 ? `${(1000 * height).toFixed(0)} m` : `${height.toFixed(1)} km`;
    const share = this.share();
    const much =
      share >= 1
        ? "all of the star"
        : `${(100 * share).toFixed(share < 0.095 ? 1 : 0)} % of the star`;
    return `${where} up · ${much} in sight`;
  }

  speed(): SpeedReadout {
    const { k } = this;
    const [e0] = cameraFrame(this);
    const r = this.distance();
    const moving = Math.hypot(...this.velocity);
    return lightSpeedReadout({
      gamma: e0[3],
      own: this._way ? speedText(lorentzFactor(orbitSpeed(r))) : "hovering",
      boost: k.beta,
      more: [
        this._way
          ? ["Free orbit", r < ISCO ? "not stable here" : "no push needed"]
          : ["Push to stay here", `${gText(hoverG(r, k.mass))} g`],
        ...(moving > 0.05 ? [["Camera shifts by", `${moving.toFixed(1)} km/s`] as const] : []),
      ],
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
    const [, up, back] = this._axes;
    return encodeNumbers([...this._at, ...up, ...back, this._turned, ...(this._way ?? [0, 0, 0])]);
  }

  setPose(pose: string): boolean {
    const xs = decodeNumbers(pose, 13);
    const axes = xs && parseAxes(xs.slice(3, 6), xs.slice(6, 9));
    if (!axes || !xs.every(Number.isFinite)) return false;
    const at: Vec3 = [xs[0], xs[1], xs[2]];
    const r = Math.hypot(...at);
    // Inside the star there is nothing to see. A link is rounded, so just below the eye's height is fine.
    if (r < this.k.radius || r > FARTHEST * 1.01) return false;
    this._at = at;
    this._axes = axes;
    this._turned = ((xs[9] % TURN) + TURN) % TURN;
    this.velocity = [0, 0, 0];
    this.landed = r < this.k.radius * (1 + 2 * EYE_HEIGHT);
    this._way = undefined;
    const way: Vec3 = [xs[10], xs[11], xs[12]];
    if (this.k.ride === "orbit" && this.distance() >= CLOSEST_ORBIT)
      this._way = orbitWay(at, Math.hypot(...way) > 0.1 ? way : axes[0]);
    return true;
  }
}

/** A large number as words: "250 billion". */
function gText(x: number): string {
  const units = [
    [1e12, "trillion"],
    [1e9, "billion"],
    [1e6, "million"],
  ] as const;
  const [size, name] = units.find(([s]) => x >= 0.9995 * s) ?? [1, ""];
  const n = Number((x / size).toPrecision(size === 1 ? 2 : 3));
  return `${n.toLocaleString("en")}${name && ` ${name}`}`;
}
