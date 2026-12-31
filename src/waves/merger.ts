import rows from "./merger.json";

/**
 * Two equal black holes without spin on their way to become one, in units of their total mass
 * (G = c = 1), with t = 0 where their wave is strongest.
 *
 * The motion and the wave come from SEOBNRv4 (Bohé et al. 2017, arXiv:1611.03703), a model that is fitted to
 * simulations of Einstein's equations; scripts/waves/build_merger.py writes the table. Added here:
 *
 * - Lost mass. A wave carries away dE/dt = |ḣ₂₂|² / 8π. The loss up to t is scaled so that what is left
 *   in the end is what simulations find (Healy & Lousto 2017, arXiv:1610.09713).
 * - Memory. The same loss leaves space stretched for good by |ḣ₂₂|² / 192π · sin²ι (17 + cos²ι), summed
 *   over time (Favata 2010, arXiv:1003.3486, eq. 21).
 * - The last piece of the way, where the model's motion ends: the two centres run together within some
 *   10 M. That is a guess at how it looks. By then one horizon surrounds both.
 */

/** Mass and spin (J/M²) of the black hole that is left: M0 and L0 in Healy & Lousto's table III. */
export const FINAL_MASS = 0.951659;
export const FINAL_SPIN = 0.686732;

/** The run starts and ends here. */
export const FIRST = rows.t[0];
export const LAST = rows.t[rows.t.length - 1];

/** A natural cubic spline through (xs, ys), which holds its slope beyond the ends. */
function spline(xs: readonly number[], ys: readonly number[]) {
  const n = xs.length;
  // Second derivatives, by elimination in the tridiagonal system.
  const m = new Array<number>(n).fill(0);
  const c = new Array<number>(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const [a, b] = [xs[i] - xs[i - 1], xs[i + 1] - xs[i]];
    const bend = 6 * ((ys[i + 1] - ys[i]) / b - (ys[i] - ys[i - 1]) / a);
    const pivot = 2 * (a + b) - a * c[i - 1];
    c[i] = b / pivot;
    m[i] = (bend - a * m[i - 1]) / pivot;
  }
  for (let i = n - 2; i > 0; i--) m[i] -= c[i] * m[i + 1];
  const slope = (i: number, u: number) => {
    const h = xs[i + 1] - xs[i];
    const w = 1 - u;
    return (
      (ys[i + 1] - ys[i]) / h + (h / 6) * ((3 * u * u - 1) * m[i + 1] - (3 * w * w - 1) * m[i])
    );
  };
  return (x: number): number => {
    if (x <= xs[0]) return ys[0] + slope(0, 0) * (x - xs[0]);
    if (x >= xs[n - 1]) return ys[n - 1] + slope(n - 2, 1) * (x - xs[n - 1]);
    let [lo, hi] = [0, n - 1];
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (xs[mid] <= x) lo = mid;
      else hi = mid;
    }
    const h = xs[hi] - xs[lo];
    const u = (x - xs[lo]) / h;
    const w = 1 - u;
    const curve = ((u * u * u - u) * m[hi] + (w * w * w - w) * m[lo]) * ((h * h) / 6);
    return w * ys[lo] + u * ys[hi] + curve;
  };
}

const size = spline(rows.t, rows.h);
/** Half the phase of the wave, and the angle that the pair has turned. */
export const wavePhase = spline(rows.t, rows.phase);
export const orbitAngle = spline(rows.t, rows.orbit);

/** |h₂₂| times the distance. After the run it dies away at the rate at which the remnant rings down. */
export const waveSize = (t: number): number =>
  t < LAST ? size(Math.max(t, FIRST)) : size(LAST) * Math.exp((LAST - t) / RING_DOWN);
/** Time in which the ringing falls by a factor e, read off the end of the table. */
const RING_DOWN = 20 / Math.log(size(LAST - 40) / size(LAST - 20));

const moving = rows.r.filter((r) => r !== null);
const modelDistance = spline(rows.t.slice(0, moving.length), moving);
const MODEL_END = rows.t[moving.length - 1];

/** Schwarzschild's r as an isotropic radius, for mass 1: r = ρ (1 + 1/2ρ)². */
export const isotropic = (r: number): number => (r - 1 + Math.sqrt(Math.max(r * r - 2 * r, 0))) / 2;

const END_DISTANCE = isotropic(modelDistance(MODEL_END));
const END_SPEED = (END_DISTANCE - isotropic(modelDistance(MODEL_END - 0.1))) / 0.1;

/** How far apart the centres are, in isotropic coordinates. */
export function separation(t: number): number {
  if (t <= MODEL_END) return isotropic(modelDistance(Math.max(t, FIRST)));
  const s = t - MODEL_END;
  // Goes on at the same speed, and comes to rest at 0.
  return END_DISTANCE * Math.exp((END_SPEED / END_DISTANCE) * s - (s / 7) ** 2);
}

/** Step of the sums over time, and of the table for the shader. */
export const STEP = 0.5;
export const COUNT = Math.round((LAST - FIRST) / STEP) + 1;

/** ∫ |ḣ₂₂|² dt from the start of the run to each time of the table. */
const radiated = (() => {
  const out = new Float64Array(COUNT);
  const rate = (t: number): number => {
    const e = 1e-3;
    const growth = (waveSize(t + e) - waveSize(t - e)) / (2 * e);
    const turning = (wavePhase(t + e) - wavePhase(t - e)) / e;
    return growth ** 2 + (waveSize(t) * turning) ** 2;
  };
  for (let i = 1; i < COUNT; i++) {
    const t = FIRST + i * STEP;
    out[i] = out[i - 1] + (STEP / 6) * (rate(t - STEP) + 4 * rate(t - STEP / 2) + rate(t));
  }
  return out;
})();

/** ∫ |ḣ₂₂|² dt up to t, which both the lost mass and the memory go by. */
export function radiatedBy(t: number): number {
  const x = Math.min(Math.max((t - FIRST) / STEP, 0), COUNT - 1);
  const i = Math.min(Math.floor(x), COUNT - 2);
  return radiated[i] + (x - i) * (radiated[i + 1] - radiated[i]);
}
const ALL_RADIATED = radiated[COUNT - 1];

/**
 * The mass that is left at t, of 1 for the two holes far apart. The wave's power is |ḣ₂₂|² / 8π, both
 * modes together (Favata 2010, eq. 2, squared and summed over all directions), and what is left in the end is
 * known from simulations. So the run starts at 0.988: the rest went off in the long time before.
 */
export const massLeft = (t: number): number =>
  FINAL_MASS + (ALL_RADIATED - radiatedBy(t)) / (8 * Math.PI);

/** Turns the pair still has to go before the wave is strongest. */
export const turnsLeft = (t: number): number => (orbitAngle(0) - orbitAngle(t)) / (2 * Math.PI);

/** The time at which that many turns are left. */
export function timeAtTurns(turns: number): number {
  let [lo, hi] = [FIRST, 0];
  if (turns >= turnsLeft(lo)) return lo;
  while (hi - lo > 1e-6) {
    const mid = (lo + hi) / 2;
    if (turnsLeft(mid) > turns) lo = mid;
    else hi = mid;
  }
  return hi;
}

/** Place and velocity of one of the holes in the plane of their orbit. The other is opposite. */
export interface Hole {
  readonly at: readonly [number, number];
  readonly v: readonly [number, number];
}

export function hole(t: number): Hole {
  const place = (s: number): [number, number] => {
    const d = separation(s) / 2;
    const angle = orbitAngle(s);
    return [d * Math.cos(angle), d * Math.sin(angle)];
  };
  const e = 0.01;
  const [a, b] = [place(t - e), place(t + e)];
  return { at: place(t), v: [(b[0] - a[0]) / (2 * e), (b[1] - a[1]) / (2 * e)] };
}

/**
 * How far the two have become one spinning hole, 0 to 1: the spin of the orbit then is the spin of
 * the hole itself.
 */
export function united(t: number): number {
  const d = separation(t) / END_DISTANCE;
  return t <= MODEL_END ? 0 : 1 - d * d;
}
