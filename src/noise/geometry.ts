import { BALL, FINER, type Level, type Noise, type Vec3, look, potential } from "./field";

/**
 * Light in the noisy space. It runs as in glass with refractive index n = e^(−2Φ) (Fermat's principle). Along
 * the length s of its way on the map only its direction t changes: t′ = −2 (∇Φ − t (t·∇Φ)).
 */

/** A ray followed back in time: its place, and the unit vector to where the light came from. */
export interface Ray {
  readonly at: Vec3;
  readonly way: Vec3;
}

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (a: Vec3, b: Vec3, h: number): Vec3 => [
  a[0] + h * b[0],
  a[1] + h * b[1],
  a[2] + h * b[2],
];
export const unit = (v: Vec3): Vec3 => add([0, 0, 0], v, 1 / Math.hypot(...v));

/** Turns a direction for a length h while the slope stays the same. Right to third order in h. */
function turned(way: Vec3, slope: Vec3, h: number): Vec3 {
  const along = dot(way, slope);
  const k = (-2 * h) / (1 - h * along);
  return unit(add(add(way, slope, k), way, -k * along));
}

/** One step of length h: half the way, the turn, the other half (Strang's splitting, as in the leapfrog method). */
export function step(all: readonly Level[], { at, way }: Ray, h: number, read = look): Ray {
  const middle = add(at, way, h / 2);
  const next = turned(way, potential(all, middle, read).slope, h);
  return { at: add(middle, next, h / 2), way: next };
}

/** The longest step, in lumps of the finest kind that is there. */
const LONGEST = 0.6;

/**
 * How long a step may be. Its error grows with Φ/size³ and with the length cubed, so stronger and finer noise
 * takes shorter steps. `scale` is the length for a strength and a size of 1.
 */
export function stepLength({ strength, size, fine }: Noise, scale: number): number {
  const rough = strength * (1 + fine * FINER ** 3);
  const finest = size / (fine > 0 ? FINER : 1);
  return Math.min(scale * size * Math.cbrt(1 / Math.max(rough, 1e-9)), LONGEST * finest);
}

/** How far along its straight way a ray enters and leaves the ball, if it meets it ahead. */
export function crossing({ at, way }: Ray): [number, number] | undefined {
  const b = dot(at, way);
  const d = b * b - dot(at, at) + BALL * BALL;
  if (d <= 0) return undefined;
  const root = Math.sqrt(d);
  return root - b > 0 ? [Math.max(-b - root, 0), root - b] : undefined;
}

export interface Traced {
  /** Where the ray leaves the ball, or where it began if it never meets it. From there it runs straight. */
  readonly end: Ray;
  /** Whether it left at all. In strong noise it can go round and round. */
  readonly out: boolean;
  readonly steps: number;
  readonly path?: Vec3[];
}

/** Follows a ray through the ball. */
export function trace(
  all: readonly Level[],
  start: Ray,
  h: number,
  { maxSteps = 5000, keepPath = false } = {},
): Traced {
  const path = keepPath ? [start.at] : undefined;
  const met = crossing(start);
  if (!met) return { end: start, out: true, steps: 0, path };
  let ray: Ray = { at: add(start.at, start.way, met[0]), way: start.way };
  path?.push(ray.at);
  for (let steps = 1; steps <= maxSteps; steps++) {
    ray = step(all, ray, h);
    path?.push(ray.at);
    if (dot(ray.at, ray.at) > BALL * BALL && dot(ray.at, ray.way) > 0)
      return { end: ray, out: true, steps, path };
  }
  return { end: ray, out: false, steps: maxSteps, path };
}
