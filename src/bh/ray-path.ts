import {
  type State,
  field,
  fieldGradient,
  horizon,
  lower,
  metric,
  photonOrbit,
  radius,
  rk4,
  velocity,
} from "./kerr";
import { toMino, turningRadius } from "./mino";

/**
 * The way of single light rays round the hole in Kerr–Schild x, y, z, for the map. It ends them by the same rules as
 * the shader (`trace` in wgsl/kerr.wgsl), so the map and the picture agree about what is dark.
 */

type Vec3 = [number, number, number];

/** What light meets there. */
export interface Surroundings {
  readonly a: number;
  /** Radius of the star that takes the hole's place, or 0. */
  readonly star: number;
  /** Inner and outer radius of a disc that light cannot pass. */
  readonly disc?: readonly [number, number];
  /** Without it rays are straight lines in these coordinates. */
  readonly bending: boolean;
}

export interface RayPath {
  readonly points: readonly Vec3[];
  readonly end: "sky" | "hole" | "star" | "disc";
}

/** Longest step over the radius: smooth enough for a map. */
const STEP = 0.12;
const MOST_STEPS = 400;

/**
 * How far out a ray can be that is followed back from here, if the constants of motion set a limit. As in the shader: only
 * needed at the horizon and inside it, where a long step could throw a ray out that never was outside.
 */
function limitOf(a: number, at: Vec3, p: Float64Array): number {
  const rh = horizon(a);
  const r = radius(a, ...at);
  if (r > 1.05 * rh) return p[0] <= 0 ? 2.002 : Infinity;
  const photon = toMino(
    a,
    at,
    Array.from(p, (c) => -c),
  );
  // Out through the horizon only if E (r₊² + a²) − aL > 0 there.
  if (r < rh && photon.E * (rh * rh + a * a) - a * photon.L <= 0) return 0.999 * rh;
  if (p[0] <= 0) return 2.002;
  return 1.001 * turningRadius(photon, r) || Infinity;
}

/**
 * Follows light back from the camera at `at`. `k` is the 4-vector that it is followed along: a direction in the camera's
 * frame minus the camera's 4-velocity. Beyond `far` rays on their way out are straight, and only their direction is added.
 */
export function rayPath(
  { a, star, disc, bending }: Surroundings,
  at: Vec3,
  k: ArrayLike<number>,
  far: number,
): RayPath {
  const p = lower(metric(a, ...at), k);
  const surface = star || horizon(a);
  const lightOrbit = photonOrbit(a);
  const limit = star || !bending ? Infinity : limitOf(a, at, p);
  const straight = Math.hypot(k[1], k[2], k[3]) || 1;
  const points: Vec3[] = [at];
  let s: State = Float64Array.of(0, ...at, ...p);
  if (!bending && !star && p[0] <= 0) return { points, end: "hole" };
  // Without bending a camera inside the horizon has nothing in its way.
  const solid = bending || radius(a, ...at) > surface;
  for (let i = 0; i < MOST_STEPS; i++) {
    const x: Vec3 = [s[1], s[2], s[3]];
    const r = field(a, ...x).r;
    const v = bending ? velocity(a, s) : k;
    const { dr } = fieldGradient(a, ...x);
    const outward = dr[0] * v[1] + dr[1] * v[2] + dr[2] * v[3];
    if (star && r < star) return { points, end: "star" };
    if (!star && solid && outward <= 0 && r < (bending ? 1.01 : 1) * surface)
      return { points, end: "hole" };
    if (r > limit) return { points, end: "hole" };
    if (outward > 0 && r > Math.max(far, lightOrbit)) {
      const l = Math.hypot(v[1], v[2], v[3]);
      points.push(x.map((c, j) => c + (4 * far * v[j + 1]) / l) as Vec3);
      return { points, end: "sky" };
    }
    // Shorter near the surface, or a ray that only grazes it would seem to hit.
    const near = Math.min(Math.max(1.5 * Math.abs(r - surface), 0.1), 1);
    const long = STEP * r * near;
    let next: State;
    if (bending) next = rk4(a, s, long / Math.max(Math.hypot(v[1], v[2], v[3]), 1));
    else next = s.map((c, j) => (j > 0 && j < 4 ? c + (long * k[j]) / straight : c)) as State;
    if (!next.every(Number.isFinite)) break;
    if (disc && s[3] * next[3] <= 0 && s[3] !== next[3]) {
      const t = s[3] / (s[3] - next[3]);
      const meets: Vec3 = [s[1] + t * (next[1] - s[1]), s[2] + t * (next[2] - s[2]), 0];
      const there = radius(a, ...meets);
      if (there >= disc[0] && there <= Math.min(disc[1], limit)) {
        points.push(meets);
        return { points, end: "disc" };
      }
    }
    s = next;
    points.push([s[1], s[2], s[3]]);
  }
  // It winds at the horizon or round the light orbit.
  return { points, end: "hole" };
}
