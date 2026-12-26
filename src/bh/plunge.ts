/**
 * Gas that falls from a thin disc's inner edge, the innermost stable circular orbit (ISCO), into the
 * hole, after Mummery & Balbus 2022 and 2023. Units of the mass (M = 1).
 *
 * - Motion: the gas keeps the energy and angular momentum of the ISCO and falls freely in the
 *   equatorial plane. Simulations of thin discs stay close to this (Rule et al. 2026,
 *   arXiv:2608.06278), best for slow spins.
 * - Heat: magnetic fields let the falling gas pull back on the disc, so the disc's edge is not cold.
 *   From there on the gas neither gains nor loses heat, and radiation carries its pressure: falling
 *   ever faster thins it out, and gravity flattens it. (Mummery et al. 2024, arXiv:2405.09175, A33.)
 */
import { circularVelocity, isco, keplerOmega, metric, pageThorneFlux } from "./kerr";

/**
 * Inwards speed u^r at the ISCO, against √(2 / 3 r_I): the slow drift that carries the gas over the
 * edge. The temperature further in depends on it only as its power 1/28.
 */
const DRIFT = 0.03;

export interface OrbitConstants {
  /** Energy per mass, −u_t. */
  readonly energy: number;
  /** Angular momentum per mass, u_φ. */
  readonly spin: number;
}

/** Energy and angular momentum of the circular orbit at the ISCO, which the falling gas keeps. */
export function iscoConstants(a: number): OrbitConstants {
  const x = Math.sqrt(isco(a) ** 2 + a * a);
  const u = circularVelocity(a, x, 0);
  const g = metric(a, x, 0, 0);
  const low = (i: number) => g[4 * i] * u[0] + g[4 * i + 2] * u[2];
  return { energy: -low(0), spin: x * low(2) };
}

/**
 * 4-velocity (t, r, φ) of the falling gas at r below the ISCO, in Kerr–Schild coordinates. They pass
 * through the horizon, and so does this: every 1/Δ has been divided out.
 */
export function plungeVelocity(a: number, r: number): [number, number, number] {
  const { energy, spin } = iscoConstants(a);
  const edge = isco(a);
  const ur = -Math.sqrt(2 / (3 * edge)) * Math.pow(Math.max(edge / r - 1, 0), 1.5);
  const k = spin - a * energy;
  const s = r * r + a * a;
  const share = (r * r + k * k) / (energy * s - a * spin - r * r * ur);
  return [(a * k + s * share) / (r * r) - ur, ur, (k + a * share) / (r * r)];
}

/**
 * Flux of a thin disc (as `pageThorneFlux`) whose edge is pulled back by the gas that falls in: that
 * gas hands the share `pull` of its angular momentum back to the disc. The work done by this torque
 * leaves the disc as light (Agol & Krolik 2000).
 */
export function discFlux(a: number, r: number, pull: number): number {
  const edge = isco(a);
  if (r < edge) return 0;
  const { energy, spin } = iscoConstants(a);
  const x = Math.sqrt(r);
  const torque = pull * spin * (energy - keplerOmega(a, edge) * spin);
  return pageThorneFlux(a, r) + (1.5 * torque) / (x ** 4 * (x ** 3 - 3 * x + 2 * a));
}

/** Temperature of the falling gas at r below the ISCO, over that at the ISCO. */
export function plungeHeat(a: number, r: number): number {
  const q = isco(a) / r;
  return Math.pow(q, 17 / 28) * Math.pow(Math.max(q - 1, 0) ** 1.5 / DRIFT + 1, -1 / 28);
}

/**
 * Half width of the seam between disc and falling gas, in ln(r / r_I): an estimate. The two models
 * joined at the ISCO itself leave a dark line, with a kink. Such cusps are "almost certainly unphysical"
 * and simulations change smoothly there, as turbulence carries gas over the edge from up to about one
 * ISCO radius away (Mummery, Mori & Balbus 2024, arXiv:2402.05561).
 */
export const SEAM = 0.2;

/**
 * Fourth root of the flux of the thin disc and of the gas that falls from it, which is proportional
 * to the temperature. Across the seam it is the cubic that meets both sides with their slopes.
 */
export function discHeat(a: number, r: number, pull: number): number {
  const edge = isco(a);
  const side = (x: number) => {
    const q = edge * Math.exp(x);
    const heat = Math.pow(discFlux(a, Math.max(q, edge), pull), 0.25);
    return x < 0 ? heat * plungeHeat(a, q) : heat;
  };
  const x = Math.log(r / edge);
  // Without a pull the falling gas is dark, and the disc ends at the ISCO.
  if (Math.abs(x) >= SEAM || pull <= 0) return side(x);
  const d = 1e-4;
  const slope = (at: number) => ((side(at + d) - side(at - d)) / (2 * d)) * 2 * SEAM;
  const t = (x / SEAM + 1) / 2;
  const [t2, t3] = [t * t, t * t * t];
  return (
    (2 * t3 - 3 * t2 + 1) * side(-SEAM) +
    (t3 - 2 * t2 + t) * slope(-SEAM) +
    (3 * t2 - 2 * t3) * side(SEAM) +
    (t3 - t2) * slope(SEAM)
  );
}
