import { COUNT, FINAL_MASS, FINAL_SPIN, FIRST, STEP, hole, massLeft, united } from "./merger";
import type { Vec3 } from "./wave";

/**
 * How light runs past the two holes, in units of their total mass (G = c = 1).
 *
 * No formula describes space around two black holes that circle each other. This is an approximation
 * that is right in the cases that are known:
 *
 *   ds² = −α² dt² + ψ⁴ (dx + β dt)² ,  U = Σ m / 2r ,  ψ = 1 + U ,  α = (1 − U) / (1 + U) .
 *
 * One hole at rest is Schwarzschild's in isotropic coordinates, exactly. For two that stand still, the
 * space is an exact solution at that moment (Brill & Lindquist 1963). Far away it is what Newton's
 * potential does to light, with the full factor of two.
 *
 * Light then moves as in a glass whose refractive index is n = ψ²/α, an "optical metric" (Gordon 1923): it
 * bends towards the holes, and where U = 1 it stops, which is the horizon. Moving glass drags light along
 * by the fraction 1 − 1/n² of its speed, as Fresnel found for water, and moving holes do the same:
 * β = −(1 − 1/n²) V, with V the holes' velocity. That is the boosted Schwarzschild metric to first order in V.
 * The remnant's spin is a V that goes round it.
 *
 * The wave carries mass away. Outside the shell in which it travels light still feels all of it, inside only
 * what is left. Where a ray meets the shell, at a distance r, it turns by sin χ · Δm / r against people who
 * hover on either side (`kink`). This is exact for a round shell of light (Vaidya's space).
 */

/** The holes at a moment: one of the two and its velocity, the spin's share, and the mass left. */
export interface Holes {
  readonly at: Vec3;
  readonly v: Vec3;
  readonly united: number;
}

export function holesAt(t: number): Holes {
  const { at, v } = hole(t);
  return { at: [at[0], at[1], 0], v: [v[0], v[1], 0], united: united(t) };
}

/** The remnant's angular momentum. */
const SPIN = FINAL_SPIN * FINAL_MASS ** 2;
/**
 * V round the remnant is Ω × x with Ω = J / 2M (ρ² + s²). This gives a spinning body's drag far away, and
 * with this s² the horizon turns as fast as Kerr's, χ / 2M (1 + √(1 − χ²)).
 */
const TURNING = SPIN / (2 * FINAL_MASS);
const KERR_RATE = FINAL_SPIN / (2 * FINAL_MASS * (1 + Math.sqrt(1 - FINAL_SPIN ** 2)));
const TURNING_CORE = TURNING / KERR_RATE - (FINAL_MASS / 2) ** 2;

/** What the shader takes from here. */
export const turning = { rate: TURNING, core: TURNING_CORE } as const;

/** Time that light takes from the holes to an isotropic radius ρ: Schwarzschild's r* = r + 2 ln(r/2 − 1). */
export function delay(rho: number): number {
  const r = rho * (1 + 0.5 / rho) ** 2;
  return r > 2.6 ? r + 2 * Math.log(r / 2 - 1) : 0;
}

/** Where light is slow: 1/n, and V, which is how space moves along. */
export function medium(x: Vec3, { at, v, united: w }: Holes, mass: number) {
  const plus = Math.hypot(x[0] - at[0], x[1] - at[1], x[2] - at[2]);
  const minus = Math.hypot(x[0] + at[0], x[1] + at[1], x[2] + at[2]);
  const [a, b] = [mass / (4 * plus), mass / (4 * minus)];
  const u = a + b;
  const share = (a - b) / u;
  const turn = (w * TURNING) / (x[0] ** 2 + x[1] ** 2 + x[2] ** 2 + TURNING_CORE);
  const flow: Vec3 = [share * v[0] - turn * x[1], share * v[1] + turn * x[0], share * v[2]];
  return { c: Math.max(1 - u, 0) / (1 + u) ** 3, u, flow };
}

/** No closer than this does the wave count as a shell: it has yet to form there. */
const SHELL_FROM = 10;

/** The change of q where the mass that light feels grows by `more` on the way out at x. */
export function kink(x: Vec3, q: Vec3, more: number): Vec3 {
  const r = Math.hypot(...x);
  const size = Math.hypot(...q);
  const along = (x[0] * q[0] + x[1] * q[1] + x[2] * q[2]) / (size * size);
  const k = (-more * size) / (r * Math.max(r, SHELL_FROM));
  return x.map((v, i) => k * (v - along * q[i])) as Vec3;
}

/** What the camera's ray meets. `frequency` is the light's at the camera over what it was far away. */
export interface Seen {
  /** Where the light came from, or undefined: from a hole. */
  readonly from?: Vec3;
  readonly frequency: number;
  readonly path: Vec3[];
}

/**
 * Follows the light that arrives at `eye` from direction d at time t back to where it came from. `t` is the time
 * of the holes and of the wave that both reach the eye now: the light set out a `delay` earlier.
 *
 * With q = −p, which points back along the ray, the energy is ω = |q|/n − (1 − 1/n²) V·q, and
 * dx/ds = ∂ω/∂q, dq/ds = −∂ω/∂x for the time s that is counted backwards. This is the reference for
 * wgsl/trace.wgsl, with the gradients taken by differences.
 */
export function trace(t: number, eye: Vec3, d: Vec3, scale = 0.05, moving = true): Seen {
  type State = readonly number[]; // x, q, s
  const early = t + delay(Math.hypot(...eye));
  const massAt = (x: Vec3, s: number) => massLeft(moving ? early - s - delay(Math.hypot(...x)) : t);
  const energy = (x: Vec3, q: Vec3, s: number, m: number): number => {
    const h = holesAt(moving ? early - s : t);
    const { c, flow } = medium(x, moving ? h : { ...h, v: [0, 0, 0] }, m);
    return Math.hypot(...q) * c - (1 - c * c) * (flow[0] * q[0] + flow[1] * q[1] + flow[2] * q[2]);
  };
  const change = (y: State): number[] => {
    const [x, q] = [y.slice(0, 3) as Vec3, y.slice(3, 6) as Vec3];
    const near = holesAt(moving ? early - y[6] : t);
    const m = massAt(x, y[6]);
    const e = 1e-4 * nearest(x, near);
    const along = (v: Vec3, i: number, by: number) => {
      const w: Vec3 = [...v];
      w[i] += by;
      return w;
    };
    const dq = [0, 1, 2].map(
      (i) => (energy(along(x, i, -e), q, y[6], m) - energy(along(x, i, e), q, y[6], m)) / (2 * e),
    );
    const f = 1e-4 * Math.hypot(...q);
    const dx = [0, 1, 2].map(
      (i) => (energy(x, along(q, i, f), y[6], m) - energy(x, along(q, i, -f), y[6], m)) / (2 * f),
    );
    return [...dx, ...dq, 1];
  };
  const add = (y: State, k: State, h: number) => y.map((v, i) => v + h * k[i]);
  const far = 40 * Math.hypot(...eye);
  const path: Vec3[] = [eye];
  let y: State = [...eye, ...d, 0];
  const start = medium(eye, holesAt(t), massLeft(t));
  // What someone who hovers at the eye measures for |q| = 1.
  const measured = 1 / (1 + start.u) ** 2;
  for (let i = 0; i < 20000; i++) {
    const x = y.slice(0, 3) as Vec3;
    const holes = holesAt(moving ? early - y[6] : t);
    const { c } = medium(x, holes, 1);
    if (c < 0.02) return { frequency: 0, path };
    const outward = x[0] * y[3] + x[1] * y[4] + x[2] * y[5] > 0;
    if (outward && Math.hypot(...x) > far) {
      const size = Math.hypot(y[3], y[4], y[5]);
      return {
        from: [y[3] / size, y[4] / size, y[5] / size],
        frequency: measured / size,
        path,
      };
    }
    const h = (scale * nearest(x, holes)) / Math.max(c, 0.05);
    const k1 = change(y);
    const k2 = change(add(y, k1, h / 2));
    const k3 = change(add(y, k2, h / 2));
    const k4 = change(add(y, k3, h));
    y = y.map((v, j) => v + (h / 6) * (k1[j] + 2 * k2[j] + 2 * k3[j] + k4[j]));
    const now = y.slice(0, 3) as Vec3;
    const more = massAt(now, y[6]) - massAt(x, y[6] - h);
    const turn = kink(now, y.slice(3, 6) as Vec3, more);
    y = y.map((v, j) => (j > 2 && j < 6 ? v + turn[j - 3] : v));
    path.push(y.slice(0, 3) as Vec3);
  }
  return { frequency: 0, path };
}

/**
 * How far the holes' pull moves a star that is seen a quarter turn away from them, by an eye at a distance
 * `far`: away from the holes, in radians. The wave takes mass with it, so this falls once it has passed. In a
 * weak field the turns along the way just add up.
 */
export function pull(t: number, far: number): number {
  const early = t + delay(far);
  const pieces = 48;
  // Even steps in the angle that the ray sweeps, seen from the holes.
  const step = Math.PI / 2 / pieces;
  let sum = 0;
  let before = massLeft(t);
  for (let i = 0; i < pieces; i++) {
    const mass = (angle: number) => {
      const r = far / Math.max(Math.cos(angle), 1e-3);
      return massLeft(early - far * Math.tan(angle) - delay(r));
    };
    const middle = (i + 0.5) * step;
    const after = mass((i + 1) * step);
    // 2m b / r³ ds, and the turn where the ray meets the wave (`kink`).
    sum += (2 * mass(middle) * Math.cos(middle) * step) / far;
    sum += ((after - before) * Math.cos(middle) ** 2) / far;
    before = after;
  }
  return sum;
}

/** The distance to the nearer hole. */
const nearest = (x: Vec3, { at }: Holes): number =>
  Math.min(
    Math.hypot(x[0] - at[0], x[1] - at[1], x[2] - at[2]),
    Math.hypot(x[0] + at[0], x[1] + at[1], x[2] + at[2]),
  );

/** Floats in a row of the shader's table: place and velocity of one hole, mass left, `united`. */
export const ROW = 8;

/** The holes at every STEP from FIRST on, for the shader. */
export function holesTable(): Float32Array<ArrayBuffer> {
  const out = new Float32Array(COUNT * ROW);
  for (let i = 0; i < COUNT; i++) {
    const t = FIRST + i * STEP;
    const { at, v, united: w } = holesAt(t);
    out.set([at[0], at[1], v[0], v[1], massLeft(t), w, 0, 0], i * ROW);
  }
  return out;
}
