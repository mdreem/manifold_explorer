/**
 * Two black holes at rest (the Majumdar–Papapetrou solution), in units with G = c = 1:
 *
 *   ds² = −U⁻² dt² + U² (dx² + dy² + dz²),   U = 1 + m₁/|x − x₁| + m₂/|x − x₂|
 *
 * Both holes carry as much electric charge as a black hole can have, and of the same sign. It pushes
 * them apart exactly as hard as gravity pulls them together, at any distance. In these coordinates
 * a horizon is a single point, although its area is 4π m².
 *
 * Light goes as in glass with refractive index U² (Fermat's principle). With a suitable
 * parameter its path obeys Newton's law, x″ = ½ ∇U⁴ with |x′| = U², which is all that is solved here.
 */

export type Vec3 = [number, number, number];

export interface Hole {
  readonly at: Vec3;
  readonly mass: number;
  /** Within this distance, light on its way in never comes out again: see `trapRadius`. */
  readonly trap: number;
}

export type Pair = readonly [Hole, Hole];

/** Closer together than this, they count as one hole. */
const MERGED = 0.02;

/**
 * Two holes of these masses on the x axis, a coordinate distance `apart`, with their centre of mass at the
 * origin. The first is on the side of −x.
 */
export function pairOf(m1: number, m2: number, apart: number): Pair {
  const total = m1 + m2;
  if (apart < MERGED || m2 <= 0) {
    const nowhere: Hole = { at: [0, 0, 0], mass: 0, trap: 0 };
    return [{ at: [0, 0, 0], mass: total, trap: total }, nowhere];
  }
  return [
    { at: [(-apart * m2) / total, 0, 0], mass: m1, trap: trapRadius(m1, m2, apart) },
    { at: [(apart * m1) / total, 0, 0], mass: m2, trap: trapRadius(m2, m1, apart) },
  ];
}

/**
 * A distance from a hole of mass m within which light can only turn towards it. Light that touches a sphere
 * of radius r round the hole bends into it if U + 2 r ∂U/∂r < 0. The other hole, of mass
 * `other`, adds at most other/(D − r) and other/(D − r)² to U and its slope, so this holds up to the r where
 * m/r = 1 + other/(D − r) + 2 r other/(D − r)², and on every smaller sphere. For a single hole it is the light orbit.
 */
export function trapRadius(m: number, other: number, apart: number): number {
  let [low, high] = [0, Math.min(m, apart)];
  for (let i = 0; i < 60; i++) {
    const r = (low + high) / 2;
    const gap = apart - r;
    if (m / r > 1 + other / gap + (2 * r * other) / (gap * gap)) low = r;
    else high = r;
  }
  return low;
}

export const totalMass = ([a, b]: Pair): number => a.mass + b.mass;

const add = (a: Vec3, k: Vec3, h: number): Vec3 => [
  a[0] + h * k[0],
  a[1] + h * k[1],
  a[2] + h * k[2],
];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** U and its gradient. */
export function potential(pair: Pair, at: Vec3): { u: number; slope: Vec3 } {
  let u = 1;
  const slope: Vec3 = [0, 0, 0];
  for (const h of pair) {
    if (h.mass === 0) continue;
    const d = add(at, h.at, -1);
    const r = Math.hypot(...d);
    u += h.mass / r;
    for (let i = 0; i < 3; i++) slope[i] -= (h.mass * d[i]) / (r * r * r);
  }
  return { u, slope };
}

/** The nearest hole and how far it is. */
export function nearest(pair: Pair, at: Vec3): { hole: 0 | 1; distance: number } {
  const [a, b] = pair.map((h) => (h.mass > 0 ? Math.hypot(...add(at, h.at, -1)) : Infinity));
  return a <= b ? { hole: 0, distance: a } : { hole: 1, distance: b };
}

/** A ray followed back in time: its place, and x′, which points to where the light came from. */
export interface Ray {
  readonly at: Vec3;
  readonly p: Vec3;
}

/** The ray that someone at `at` sees in direction `way`, scaled so that light has frequency 1 far away. */
export function rayFrom(pair: Pair, at: Vec3, way: Vec3): Ray {
  const { u } = potential(pair, at);
  return { at, p: way.map((x) => (x * u * u) / Math.hypot(...way)) as Vec3 };
}

/** ½ ∇U⁴. */
function pull(pair: Pair, at: Vec3): Vec3 {
  const { u, slope } = potential(pair, at);
  return slope.map((s) => 2 * u * u * u * s) as Vec3;
}

/**
 * One step of length h by Nyström's method of fourth order. The force depends on the place alone, so
 * three evaluations do for what takes Runge and Kutta's method four.
 */
export function step(pair: Pair, { at, p }: Ray, h: number): Ray {
  const k1 = pull(pair, at);
  const k2 = pull(pair, add(add(at, p, h / 2), k1, (h * h) / 8));
  const k3 = pull(pair, add(add(at, p, h), k2, (h * h) / 2));
  const mean = (a: number, b: number, c: number): Vec3 =>
    [0, 1, 2].map((i) => (a * k1[i] + b * k2[i] + c * k3[i]) / 6) as Vec3;
  return {
    at: add(add(at, p, h), mean(1, 2, 0), h * h),
    p: add(p, mean(1, 4, 1), h),
  };
}

/** From this far out, all that is left of the holes' pull is that of their whole mass at one point. */
export const farOut = (pair: Pair): number =>
  60 * totalMass(pair) + 5 * Math.hypot(...add(pair[1].at, pair[0].at, -1));

/**
 * Where a ray on its way out points in the end. Far out U⁴ ≈ 1 + 4M/r, so it moves like a comet
 * round a mass 2M, on a hyperbola. Its asymptote follows from the constants of that motion: the angular
 * momentum L and the Laplace–Runge–Lenz vector A = x′ × L − 2M x/r.
 */
export function asymptote(mass: number, { at, p }: Ray): Vec3 {
  const k = 2 * mass;
  const r = Math.hypot(...at);
  const l = cross(at, p);
  const a = add(cross(p, l), at, -k / r);
  const speed = Math.sqrt(Math.max(dot(p, p) - (2 * k) / r, 0));
  const d = cross(l, a).map((x, i) => speed * x - k * a[i]) as Vec3;
  const size = Math.hypot(...d);
  return d.map((x) => x / size) as Vec3;
}

/** What becomes of a ray: it comes from the sky, or from the horizon of hole 0 or 1. */
export type Fate = "sky" | 0 | 1 | "lost";

export interface Traced {
  /** "lost": it went round and round for as long as it was followed. */
  readonly fate: Fate;
  /** Direction on the sky, a unit vector, if it gets there. */
  readonly sky: Vec3;
  readonly steps: number;
  readonly path?: Vec3[];
}

/**
 * How long a step may be: a fraction of the distance to the nearest hole. A ray on its way out has less and
 * less ahead of it that could bend it, so its steps may grow beyond that, up to three times as long.
 */
export function stepLength(pair: Pair, { at, p }: Ray, distance: number, scale: number): number {
  const stretch = dot(at, p) > 0 ? Math.min(1 + distance / (5 * totalMass(pair)), 3) : 1;
  return (scale * stretch * distance) / Math.hypot(...p);
}

/** Follows a ray to its end. */
export function trace(
  pair: Pair,
  start: Ray,
  opts: { scale?: number; maxSteps?: number; keepPath?: boolean } = {},
): Traced {
  const { scale = 0.05, maxSteps = 4000, keepPath = false } = opts;
  const far = farOut(pair);
  const path = keepPath ? [start.at] : undefined;
  let y = start;
  for (let steps = 0; steps < maxSteps; steps++) {
    const { hole, distance } = nearest(pair, y.at);
    if (distance < pair[hole].trap && dot(add(y.at, pair[hole].at, -1), y.p) <= 0)
      return { fate: hole, sky: [0, 0, 0], steps, path };
    if (Math.hypot(...y.at) > far && dot(y.at, y.p) > 0)
      return { fate: "sky", sky: asymptote(totalMass(pair), y), steps, path };
    const next = step(pair, y, stepLength(pair, y, distance, scale));
    // |x′| = U² holds for ever. Restoring it keeps errors from adding up.
    y = rayFrom(pair, next.at, next.p);
    path?.push(y.at);
  }
  return { fate: "lost", sky: [0, 0, 0], steps: maxSteps, path };
}

/**
 * Something with a mass that falls: its place, and its velocity times γ, as measured by those at rest there.
 * `charge` is its charge against its mass, from 0 to 1, of the holes' sign. At 1 the holes push it as hard as
 * they pull.
 */
export interface Falling {
  readonly at: Vec3;
  readonly w: Vec3;
}

/** γ from γ β. */
export const gammaOfW = (w: Vec3): number => Math.sqrt(1 + dot(w, w));

/**
 * Moves something on by h of its own time (RK4). With p = U w, p² = U² (γ² − 1), and
 * γ = U E + q along the whole way for a constant E, the equations are x˙ = p/U² and
 * p˙ = (2γ² − qγ − 1) ∇U / U. For q = 1 and at rest nothing pulls.
 */
export function fall(pair: Pair, { at, w }: Falling, charge: number, h: number): Falling {
  const start = potential(pair, at).u;
  const energy = (gammaOfW(w) - charge) / start;
  const change = (x: Vec3, p: Vec3): [Vec3, Vec3] => {
    const { u, slope } = potential(pair, x);
    const gamma = u * energy + charge;
    const force = (2 * gamma * gamma - charge * gamma - 1) / u;
    return [p.map((c) => c / (u * u)) as Vec3, slope.map((s) => force * s) as Vec3];
  };
  const p = w.map((c) => c * start) as Vec3;
  const [x1, p1] = change(at, p);
  const [x2, p2] = change(add(at, x1, h / 2), add(p, p1, h / 2));
  const [x3, p3] = change(add(at, x2, h / 2), add(p, p2, h / 2));
  const [x4, p4] = change(add(at, x3, h), add(p, p3, h));
  const mean = (a: Vec3, b: Vec3, c: Vec3, d: Vec3) =>
    a.map((_, i) => (a[i] + 2 * b[i] + 2 * c[i] + d[i]) / 6) as Vec3;
  const to = add(at, mean(x1, x2, x3, x4), h);
  const moving = add(p, mean(p1, p2, p3, p4), h);
  const { u } = potential(pair, to);
  // The energy fixes the speed. Only the direction is left to the steps.
  const gamma = Math.max(u * energy + charge, 1);
  const size = Math.hypot(...moving);
  const fit = size > 0 ? Math.sqrt(gamma * gamma - 1) / size : 0;
  return { at: to, w: moving.map((c) => c * fit) as Vec3 };
}

/** The velocity (times γ) after a push that the one who is pushed feels as a·h, along the axes of those at rest. */
export function push(w: Vec3, dw: Vec3): Vec3 {
  return add(add(w, dw, 1), w, dot(w, dw) / (gammaOfW(w) + 1));
}
