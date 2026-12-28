/**
 * Gödel's rotating universe (Gödel 1949), in the coordinates of Buser, Kajari & Schleich 2013. Lengths
 * are in metres, and times in metres of light travel. With R the Gödel radius and x = r / R,
 *
 *   ds² = −(dt + √2 R x² dφ)² + dr² / (1 + x²) + r² (1 + x²) dφ² + dz².
 *
 * So space at rest with the matter is a hyperbolic plane (curvature radius R/2) times a line, and what
 * is odd is only the first bracket: clocks at rest can not be set to agree all the way round a loop.
 * √2 R x² dφ acts on light as a constant magnetic field does on a charge. Its paths, seen from above, are
 * circles of the hyperbolic plane, and none that starts at r = 0 gets further than R.
 *
 * (t, r, φ) are the points of a group, SU(1,1) with its phase unrolled: pairs of complex numbers (u, v)
 * with |u|² − |v|² = 1. The place is q = R v u / |u|, and t is √2 R times the phase of u, up to a constant.
 * Multiplying from the left moves all of spacetime along and changes nothing in it. That is how the
 * view from anywhere is found from the one at r = 0.
 */
export type Complex = readonly [re: number, im: number];
export type Flat = readonly [x: number, y: number];

const mul = ([a, b]: Complex, [c, d]: Complex): Complex => [a * c - b * d, a * d + b * c];
const conj = ([a, b]: Complex): Complex => [a, -b];
const add = ([a, b]: Complex, [c, d]: Complex): Complex => [a + c, b + d];
const phase = ([a, b]: Complex): number => Math.atan2(b, a);
export const turned = ([x, y]: Flat, angle: number): [number, number] => {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return [c * x - s * y, s * x + c * y];
};

/** The Gödel radius for a rotation of `omega` (radians per metre of light travel): Ω = √2 / R. */
export const radiusOf = (omega: number): number => Math.SQRT2 / omega;

/** A place, and how the way there turned (the phase of u). */
interface Moved {
  readonly q: [number, number];
  readonly phase: number;
}

/** Where `q`, given as seen from a place at the middle, is when that place is at `from`. */
export function carried(R: number, from: Flat, q: Flat): Moved {
  const [v1, v2] = [from, q].map(([x, y]): Complex => [x / R, y / R]);
  const [u1, u2] = [v1, v2].map(([x, y]) => Math.hypot(1, x, y));
  const u = add([u1 * u2, 0], mul(v1, conj(v2)));
  const v = add(mul([u1, 0], v2), mul(v1, [u2, 0]));
  const turn = phase(u);
  const [x, y] = turned(v, turn);
  return { q: [R * x, R * y], phase: turn };
}

/** The other way round: where `q` is for someone at `from`, who takes their own place for the middle. */
export const seenFrom = (R: number, from: Flat, q: Flat): Moved =>
  carried(R, [-from[0], -from[1]], q);

/** Something at a place and time, heading in a direction (angle from x towards y). */
export interface Event {
  readonly q: Flat;
  readonly t: number;
  readonly heading: number;
}

const changed = (R: number, e: Event, { q, phase: turn }: Moved): Event => ({
  q,
  t: e.t + Math.SQRT2 * R * turn,
  heading: e.heading + 2 * turn,
});
export const carryEvent = (R: number, from: Flat, e: Event): Event =>
  changed(R, e, carried(R, from, e.q));
export const eventSeenFrom = (R: number, from: Flat, e: Event): Event =>
  changed(R, e, seenFrom(R, from, e.q));

/** Proper distance between two places in the same plane. */
export function distance(R: number, a: Flat, b: Flat): number {
  return R * Math.asinh(Math.hypot(...seenFrom(R, a, b).q) / R);
}

/** One step of `step` metres (in the traveller's own axes) from q, and by how much the axes turn. */
export function stepFrom(R: number, q: Flat, step: Flat): { q: [number, number]; turn: number } {
  const moved = carried(R, q, step);
  return { q: moved.q, turn: 2 * moved.phase };
}

/**
 * Light that reaches r = 0 from the direction d (a unit vector), followed back by `length` metres:
 * where it was and how long ago. These are eqs. 6a to 6d of the paper, with h = ωλ:
 *   u = cos h − i C sin h,  v = (d_xy / w) sin h,  w = √(1 + d_z²),  C = √2 / w,  h = w · length / R.
 */
export function lightFrom(
  R: number,
  d: readonly [number, number, number],
  length: number,
): { q: [number, number]; z: number; ago: number } {
  const w = Math.sqrt(1 + d[2] * d[2]);
  const C = Math.SQRT2 / w;
  const h = (w * length) / R;
  const [c, s] = [Math.cos(h), Math.sin(h)];
  const turn = Math.atan2(-C * s, c);
  const [x, y] = turned([(R * d[0] * s) / w, (R * d[1] * s) / w], turn);
  // The angle atan(C tan h), without its jumps.
  const unrolled =
    Math.atan2(C * s, c) + 2 * Math.PI * Math.round((h - Math.atan2(s, c)) / (2 * Math.PI));
  return { q: [x, y], z: d[2] * length, ago: Math.SQRT2 * R * unrolled - length };
}

/** How long light needs, by the clock of someone who sends it off sideways, to come back to them. */
export const roundTrip = (R: number): number => Math.PI * R * (Math.SQRT2 - 1);
