/**
 * Light around a warp bubble (Alcubierre 1994) at constant speed, in units with c = 1:
 *
 *   ds² = −dt² + (dx − v f(r) dt)² + dy² + dz²
 *
 * Space is flat and time runs the same for all who drift with it. Only space itself moves, at
 * v f(r) along x: it is carried along inside the bubble (f = 1) and at rest far away (f = 0). So
 * light is a swimmer in a river. It goes at 1 against the water, and the water carries it.
 *
 * Seen from the bubble, X = x − v t, the river does not change with time. It runs backwards at
 * v (1 − f). Light then keeps E = |q| + v (1 − f) q_x, which gives its colour without
 * following it (see `shift`), and what an observer sees depends only on where in the
 * bubble's frame they are, not on when.
 */

export type Vec3 = [number, number, number];

export interface Bubble {
  /** Speed in units of c. Above 1 it outruns light. */
  readonly v: number;
  /** Radius, and one over the thickness of the wall. */
  readonly radius: number;
  readonly sigma: number;
}

/**
 * f(r), 1 − f(r) and f′(r). This is Alcubierre's f = (tanh σ(r+R) − tanh σ(r−R)) / 2 tanh σR,
 * rewritten without differences of nearly equal numbers: f = (1 + C) / (cosh 2σr + C) with
 * C = cosh 2σR.
 */
export function profile(b: Bubble, r: number): { f: number; rest: number; slope: number } {
  const c = Math.cosh(2 * b.sigma * b.radius);
  const below = Math.cosh(2 * b.sigma * r) + c;
  const f = (1 + c) / below;
  const s = Math.sinh(b.sigma * r);
  return {
    f,
    rest: (2 * s * s) / below,
    slope: (-2 * b.sigma * Math.sinh(2 * b.sigma * r) * f) / below,
  };
}

/** The radius at which f has a given value between 0 and 1. */
export function radiusAt(b: Bubble, f: number): number {
  const c = Math.cosh(2 * b.sigma * b.radius);
  return Math.acosh(Math.max((1 + c) / f - c, 1)) / (2 * b.sigma);
}

/** Beyond this radius f is below 1e-5 and space counts as flat and at rest. */
export const reachOf = (b: Bubble): number => b.radius + 6 / b.sigma;

/**
 * Where the river runs at the speed of light in the bubble's frame. Nothing outside can keep up with
 * the bubble. Infinite up to light speed.
 */
export const outrunRadius = (b: Bubble): number => (b.v > 1 ? radiusAt(b, 1 - 1 / b.v) : Infinity);

/**
 * A ray followed back in time. X is in the bubble's frame. q points to where the light came from,
 * and its length is the light's frequency for someone drifting with space.
 */
export interface Ray {
  readonly at: Vec3;
  readonly q: Vec3;
}

/** d/ds of a ray, with s the time going back. */
export function change(b: Bubble, { at, q }: Ray): Ray {
  const r = Math.hypot(...at);
  const w = Math.hypot(...q);
  const { rest, slope } = profile(b, r);
  const pull = r > 0 ? (b.v * q[0] * slope) / r : 0;
  return {
    at: [q[0] / w + b.v * rest, q[1] / w, q[2] / w],
    q: [pull * at[0], pull * at[1], pull * at[2]],
  };
}

export const along = (a: Vec3, k: Vec3, h: number): Vec3 => [
  a[0] + h * k[0],
  a[1] + h * k[1],
  a[2] + h * k[2],
];

/** One RK4 step of length h. */
export function step(b: Bubble, y: Ray, h: number): Ray {
  const go = (k: Ray, d: number): Ray => ({ at: along(y.at, k.at, d), q: along(y.q, k.q, d) });
  const k1 = change(b, y);
  const k2 = change(b, go(k1, h / 2));
  const k3 = change(b, go(k2, h / 2));
  const k4 = change(b, go(k3, h));
  const mean = (p: "at" | "q"): Vec3 =>
    [0, 1, 2].map((i) => (k1[p][i] + 2 * k2[p][i] + 2 * k3[p][i] + k4[p][i]) / 6) as Vec3;
  return { at: along(y.at, mean("at"), h), q: along(y.q, mean("q"), h) };
}

/** Step length: a fraction of the wall's thickness near the wall, longer away from it and where space is still. */
export function stepLength(b: Bubble, r: number, scale: number): number {
  const wall = 1 / b.sigma;
  const off = Math.max(Math.abs(r - b.radius) - wall, 0);
  return (scale * (wall + 0.5 * off)) / (1 + b.v * Math.min(2 * profile(b, r).rest, 1));
}

/** Light this much redder than when it left is black: there is no need to follow it further. */
export const DARK = 1e12;

export interface Traced {
  /** Whether it left the bubble; if not, it hangs at the horizon and is infinitely red. */
  readonly out: boolean;
  /** Where it left the bubble's reach and its q there, from then on a straight line. */
  readonly end: Ray;
  /** Time spent on the way there. */
  readonly time: number;
  /** Its points in the bubble's frame and the time at each, if asked for. */
  readonly path?: Vec3[];
  readonly times?: number[];
}

/** Follows the ray that an observer at X (bubble's frame) sees in direction q until it is outside. */
export function trace(
  b: Bubble,
  at: Vec3,
  q: Vec3,
  opts: { scale?: number; maxSteps?: number; keepPath?: boolean } = {},
): Traced {
  const reach = reachOf(b);
  let y: Ray = { at, q };
  let time = 0;
  const path = opts.keepPath ? [at] : undefined;
  const times = opts.keepPath ? [0] : undefined;
  if (Math.hypot(...at) >= reach) {
    const enter = entry(b, y, reach);
    if (enter === undefined) return { out: true, end: y, time, path, times };
    y = { at: along(at, drift(b, q), enter), q };
    time = enter;
    path?.push(y.at);
    times?.push(time);
  }
  for (let i = 0; i < (opts.maxSteps ?? 4000); i++) {
    const h = stepLength(b, Math.hypot(...y.at), opts.scale ?? 0.05);
    y = step(b, y, h);
    time += h;
    path?.push(y.at);
    times?.push(time);
    if (Math.hypot(...y.at) >= reach) return { out: true, end: y, time, path, times };
    if (Math.hypot(...y.q) > DARK * Math.hypot(...q)) break;
  }
  return { out: false, end: y, time, path, times };
}

/** The way a ray outside moves in the bubble's frame: at the speed of light, and past the bubble. */
export function drift(b: Bubble, q: Vec3): Vec3 {
  const w = Math.hypot(...q);
  return [q[0] / w + b.v, q[1] / w, q[2] / w];
}

/** When a ray from outside reaches the sphere of this radius, if it does. */
export function entry(b: Bubble, { at, q }: Ray, radius: number): number | undefined {
  const d = drift(b, q);
  const dd = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
  const half = at[0] * d[0] + at[1] * d[1] + at[2] * d[2];
  const c = at[0] * at[0] + at[1] * at[1] + at[2] * at[2] - radius * radius;
  const root = half * half - dd * c;
  if (!(half < 0) || !(root > 0)) return undefined;
  return c / (-half + Math.sqrt(root));
}

/**
 * Frequency seen over frequency sent, for light from the star in direction `star` that is seen in
 * direction `seen` (cosines of the angles to the direction of flight), by someone who drifts with space at
 * radius r. It follows from E alone, for any shape of the bubble's wall. It is 0/0 where E = 0.
 */
export function shift(b: Bubble, r: number, seen: number, star: number): number {
  return (1 + b.v * star) / (1 + b.v * profile(b, r).rest * seen);
}

/**
 * Where, in the bubble's frame, someone at rest and `away` from the line of flight sees the middle of the
 * bubble exactly sideways. The bubble has flown on while its light came, so this is behind it. Light that sets out
 * sideways (q_x = 0) keeps its direction and colour, even in the wall. Space only carries it back,
 * by v (1 − f) per unit of the way.
 */
export function placeAbreast(b: Bubble, away: number): number {
  const river = (x: number, y: number) => -b.v * profile(b, Math.hypot(x, y)).rest;
  const bent = Math.min(away, reachOf(b));
  const n = Math.ceil((bent * b.sigma * (1 + b.v)) / 0.3);
  const h = bent / n;
  let x = 0;
  for (let i = 0; i < n; i++) {
    const y = i * h;
    const k1 = river(x, y);
    const k2 = river(x + (h / 2) * k1, y + h / 2);
    const k3 = river(x + (h / 2) * k2, y + h / 2);
    const k4 = river(x + h * k3, y + h);
    x += (h / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
  }
  return x - b.v * (away - bent);
}

/**
 * Where someone at rest outside, at X, sees the bubble: the places of its middle when the light left it at
 * its wall, along x and counted from where it is now. A line from there to X points the way it is seen.
 * They are about right, for the map: this lets light go straight on through the wall.
 *
 * `ship` is the image with the ship in it. Its light is carried along as far as the wall, so it has gone A + R when the
 * bubble has moved v A since. Faster than light it comes into sight only after the bubble has passed. `old` is light
 * that met the front wall from outside, with nothing to carry it. It shows an older place the later it arrives.
 */
export function imagesOf(b: Bubble, at: Vec3): { ship?: number; old?: number } {
  const { v, radius } = b;
  const away = Math.hypot(at[1], at[2]);
  if (Math.hypot(at[0], away) <= radius) return {};
  const ship = agesOf(v, at[0], away, radius)[0];
  const old = v > 1 ? agesOf(v, at[0], away, 0)[1] : undefined;
  return { ship: ship && -v * ship, old: old && -v * old };
}

/** The solutions A > 0 of (x + v A)² + away² = (A + carried)², smallest first. */
function agesOf(v: number, x: number, away: number, carried: number): number[] {
  const a = v * v - 1;
  const half = v * x - carried;
  const c = x * x + away * away - carried * carried;
  if (Math.abs(a) < 1e-9) return half < 0 ? [-c / (2 * half)] : [];
  const root = half * half - a * c;
  if (root < 0) return [];
  return [(-half - Math.sqrt(root)) / a, (-half + Math.sqrt(root)) / a]
    .filter((t) => t > 0)
    .sort((p, q) => p - q);
}

/**
 * Half the opening angle of the cone of stars behind that never reach the ship: above light speed,
 * E > 0 on board leaves only stars with cos θ > −1/v. 0 up to light speed.
 */
export const hiddenCone = (v: number): number => (v > 1 ? Math.acos(1 / v) : 0);
