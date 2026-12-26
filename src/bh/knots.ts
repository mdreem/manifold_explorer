/**
 * Bright knots that move out along a jet, as seen in the galaxy M87 and in Li & Pu 2025
 * (arXiv:2508.17023): patches of the jet that glow many times brighter than the rest and go with the
 * plasma. Here they are patches of the jet's wall, where all of its light comes from (jet.ts).
 *
 * The flow is steady. So whatever it carries is a fixed pattern in two numbers that stay the same
 * for a piece of plasma: the time when it passed a reference radius, and its angle there. The paths
 * below give both for any place and time. Stretching by the plasma's speeding up comes with that.
 *
 * Taken from the paper: the brightness, the size across the jet, that they follow the plasma. Chosen
 * here, as nothing fixes it: how often they come, at which angle, how long they are, where they
 * light up. Times and angles are Boyer–Lindquist, which differ from Kerr–Schild only near the hole.
 */
import { seeded } from "../math/random";
import type { WallPlasma } from "./jet";

/**
 * Half the width of a knot round the jet (rad): 15 M in the paper, about 1000 M from the hole, where
 * the jet's radius is 118 M.
 */
export const KNOT_WIDTH = 15 / 118;
/** Knots light up between these multiples of the stagnation radius, where the outflow begins. */
const LIT = [1.1, 2] as const;
/** After so many knots the pattern repeats. */
export const KNOT_COUNT = 64;
/** A knot comes at most this share of the mean time between two early or late. */
const UNEVEN = 0.3;

/** A knot's time against an even beat, as a share of that beat, and its angle (rad). */
export interface Knot {
  shift: number;
  angle: number;
}

/** The knots of the upper and of the lower jet, always the same. */
export function knots(): readonly [Knot, Knot][] {
  const random = seeded(2508);
  const knot = () => ({
    shift: UNEVEN * (2 * random() - 1),
    angle: 2 * Math.PI * random(),
  });
  return Array.from({ length: KNOT_COUNT }, () => [knot(), knot()]);
}

/** The same for the shader: a vec4 for each beat. */
export function knotTable(): Float32Array<ArrayBuffer> {
  return Float32Array.from(knots().flatMap((p) => p.flatMap((k) => [k.shift, k.angle])));
}

/** Where a piece of the wall's plasma has got to. */
export interface PathPoint {
  /** Time and angle since it passed the innermost place where knots light up. */
  time: number;
  angle: number;
  /** How far knots are lit here, 0 to 1. */
  lit: number;
}

/**
 * The plasma's path at these radii, which must grow, for a stagnation radius `rest`. Below the place where knots light up it is 0.
 */
export function wallPath(
  rest: number,
  plasma: (r: number) => WallPlasma,
  radii: readonly number[],
): PathPoint[] {
  const start = LIT[0] * rest;
  const slope = (x: number) => {
    const r = Math.exp(x);
    const { u } = plasma(r);
    return [(r * u[0]) / u[1], (r * u[3]) / u[1]];
  };
  let [from, time, angle] = [Math.log(start), 0, 0];
  return radii.map((r) => {
    if (r <= start) return { time: 0, angle: 0, lit: 0 };
    // Simpson's rule in ln r, in steps of at most 0.01.
    const to = Math.log(r);
    const n = Math.ceil((to - from) / 0.01);
    const h = (to - from) / n;
    for (let i = 0; i < n; i++) {
      const [p, q, s] = [0, 0.5, 1].map((w) => slope(from + (i + w) * h));
      time += (h / 6) * (p[0] + 4 * q[0] + s[0]);
      angle += (h / 6) * (p[1] + 4 * q[1] + s[1]);
    }
    from = to;
    const w = Math.min((r / rest - LIT[0]) / (LIT[1] - LIT[0]), 1);
    return { time, angle, lit: w * w * (3 - 2 * w) };
  });
}
