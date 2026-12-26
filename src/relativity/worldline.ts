/**
 * Where moving things are seen. An observer sees each thing where it was when the light left it:
 * at its retarded time t_r, with |x(t_r)| = c·(t − t_r) for a camera at the origin.
 */

export type V3 = readonly [number, number, number];

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * How long ago (in metres of light travel, ≥ 0) a thing now at x, moving evenly at velocity v
 * (units of c, |v| < 1), sent out the light that reaches the origin now: the positive root of
 * |x − v·s| = s. The shader finds the same for every vertex, in the thing's rest frame
 * (`sets_out` in motion.wgsl), so a fast thing comes out turned and stretched as it should
 * (Penrose and Terrell).
 */
export function lookBack(x: V3, v: V3): number {
  const a = 1 - dot(v, v);
  const b = dot(x, v);
  return (Math.sqrt(b * b + a * dot(x, x)) - b) / a;
}

/**
 * The same for any path x(s), s metres of light travel ago, that is slower than light: a fixed-point
 * iteration, whose error shrinks by the speed (in units of c) in each round.
 */
export function lookBackAlong(path: (s: number) => V3, rounds = 12): number {
  let s = 0;
  for (let i = 0; i < rounds; i++) {
    const next = Math.hypot(...path(s));
    if (Math.abs(next - s) < 1e-4) return next;
    s = next;
  }
  return s;
}
