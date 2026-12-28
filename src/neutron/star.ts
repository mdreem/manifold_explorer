/**
 * Light and clocks round a neutron star: a ball that no light passes, with Schwarzschild's space outside.
 * Lengths and times here are in units of the star's mass (G = c = M = 1) unless a name says km, Hz or s.
 *
 * Every ray stays in the plane of the star's centre, the camera and its direction. With u = 1/r and
 * the angle φ about the centre, light obeys u″ = 3u² − u, and has a constant b with
 *
 *   u′² = 1/b² − F(u),   F(u) = u² (1 − 2u).
 *
 * F grows up to u = 1/3, the light ring at r = 3, and falls from there. So whether a ray meets the star
 * is known from b alone, before following it.
 */

/** GM/c² of the sun, in km, and GM/c³ in seconds. */
const SUN_KM = 1.476625;
const SUN_SECONDS = 4.925491e-6;
/** c²/(1 km), in units of the gravity on the ground of the Earth (9.80665 m/s²). */
const PER_KM_IN_G = 299792458 ** 2 / 1000 / 9.80665;

/** One unit of length for a star of this many suns, in km. */
export const kmOf = (suns: number): number => SUN_KM * suns;
/** One unit of time for a star of this many suns, in seconds. */
export const secondsOf = (suns: number): number => SUN_SECONDS * suns;

/** How fast a clock that is held at r runs, against one far away. */
export const clockRate = (r: number): number => Math.sqrt(1 - 2 / r);

/** The push that it takes to stay at r, as multiples of the Earth's gravity. */
export const hoverG = (r: number, suns: number): number =>
  PER_KM_IN_G / kmOf(suns) / (r * r * clockRate(r));

/** Below this r nothing can go round freely, and light itself can go round at it. */
export const LIGHT_RING = 3;
/** Below this r a free orbit is not stable. */
export const ISCO = 6;

/** Speed of a free circular orbit at r, for someone held in place there, and its angle per unit of time far away. */
export const orbitSpeed = (r: number): number => 1 / Math.sqrt(r - 2);
export const orbitRate = (r: number): number => r ** -1.5;

/** Speed of the ground at colatitude θ on a star that turns by `omega` per unit of time, as measured there. */
export const groundSpeed = (radius: number, omega: number, sinTheta: number): number =>
  (omega * radius * sinTheta) / clockRate(radius);

/** Ends of a ray that is followed back from the camera. */
export interface Ray {
  /** It ends on the star. Otherwise it comes from the sky. */
  readonly hit: boolean;
  /** The angle about the centre from the camera to the place on the star, or to the direction in the sky. */
  readonly angle: number;
  /** For a hit: how long the light took, in time far away. */
  readonly delay: number;
  /** Places (r, angle) on the way, if asked for. */
  readonly path?: readonly (readonly [r: number, angle: number])[];
}

const F = (u: number): number => u * u * (1 - 2 * u);

/** r + 2 ln(r/2 − 1): the time light takes straight in or out is the change of this. */
const radialTime = (r: number): number => r + 2 * Math.log(r / 2 - 1);

/**
 * Whether light that arrives at r with the constant b came from the star. `inward`: the camera looks
 * at the side of the star.
 */
export function meetsStar(radius: number, r: number, b: number, inward: boolean): boolean {
  const u = 1 / r;
  const crest = 1 / LIGHT_RING;
  // The highest F between the camera and the star is the barrier that b has to get over.
  if (inward) return u >= crest || 1 / (b * b) > F(Math.min(1 / radius, crest));
  // Looking up from below the light ring, the light can have come up from the star and turned.
  return u > crest && 1 / (b * b) < F(crest);
}

const step = (u: number, du: number, h: number): [number, number] => {
  const f = (x: number) => x * (3 * x - 1);
  const a1 = f(u);
  const v2 = du + 0.5 * h * a1;
  const a2 = f(u + 0.5 * h * du);
  const v3 = du + 0.5 * h * a2;
  const a3 = f(u + 0.5 * h * v2);
  const v4 = du + h * a3;
  const a4 = f(u + h * v3);
  return [u + (h / 6) * (du + 2 * v2 + 2 * v3 + v4), du + (h / 6) * (a1 + 2 * a2 + 2 * a3 + a4)];
};

/**
 * Follows the ray that the camera at r, held in place there, sees at `aim` (0 to π) from the middle of the star.
 * `h` is the longest step in φ.
 */
export function followRay(
  radius: number,
  r: number,
  aim: number,
  { h: longest = 0.02, keepPath = false } = {},
): Ray {
  const sin = Math.sin(aim);
  const up = -Math.cos(aim);
  const path: [number, number][] | undefined = keepPath ? [[r, 0]] : undefined;
  if (sin < 1e-9) {
    if (up > 0) return { hit: false, angle: 0, delay: 0, path };
    path?.push([radius, 0]);
    return { hit: true, angle: 0, delay: radialTime(r) - radialTime(radius), path };
  }
  const rate = clockRate(r);
  const b = (r * sin) / rate;
  const hit = meetsStar(radius, r, b, up < 0);
  const goal = 1 / radius;
  let u = 1 / r;
  let du = (-rate * up) / (r * sin);
  let angle = 0;
  let late = 0;
  // The time beyond that of the straight way, per φ; smooth also where dt/dφ is not.
  const lateness = (v: number) => b / (1 + b * v);
  for (let i = 0; i < 1e6; i++) {
    if (!hit && du < 0 && u < 1e-3 / r)
      return { hit, angle: angle + Math.atan2(u, -du), delay: 0, path };
    let h = Math.min(longest, (0.1 * u) / Math.max(Math.abs(du), 1e-9));
    let [un, dun] = step(u, du, h);
    const there = (x: number, dx: number) => x >= goal || (up < 0 && dx <= 0);
    const last = hit && there(un, dun);
    if (last) {
      // Halve the step until it ends on the ground.
      let lo = 0;
      let hi = h;
      for (let j = 0; j < 50; j++) {
        h = 0.5 * (lo + hi);
        if (there(...step(u, du, h))) hi = h;
        else lo = h;
      }
      [un, dun] = step(u, du, h);
    }
    const [, middle] = step(u, du, h / 2);
    late += (h / 6) * (lateness(du) + 4 * lateness(middle) + lateness(dun));
    [u, du] = [un, dun];
    angle += h;
    path?.push([1 / u, angle]);
    if (last) return { hit, angle, delay: radialTime(r) - radialTime(radius) + late, path };
  }
  throw new Error("a ray that never ends");
}

/**
 * How much of the star the camera at r can see, from 0 to 1 (1 also if it sees places more than once).
 * The last visible place is where light leaves along the ground, or anything if light can circle above it.
 */
export function visibleShare(radius: number, r: number): number {
  if (radius <= LIGHT_RING) return 1;
  const edge = edgeOf(radius, r);
  const { angle } = followRay(radius, r, edge * (1 - 1e-9), { h: 0.05 });
  return (1 - Math.cos(Math.min(angle, Math.PI))) / 2;
}

/** The angle from the star's middle to its edge, as seen from r by someone held in place. */
export function edgeOf(radius: number, r: number): number {
  const lowest = Math.max(radius, LIGHT_RING);
  const s = Math.min(1, ((lowest / clockRate(lowest)) * clockRate(r)) / r);
  // Below the light ring the star fills more than half of all there is to see.
  return r < LIGHT_RING ? Math.PI - Math.asin(s) : Math.asin(s);
}
