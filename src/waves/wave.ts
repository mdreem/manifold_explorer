import { radiatedBy, waveSize, wavePhase } from "./merger";

export type Vec3 = [number, number, number];

/**
 * The gravitational wave far from the holes, and what it does to starlight.
 *
 * There space is stretched by h along one direction and squeezed by h along the other, both across the
 * way p that the wave goes: h_ij = h₊ (θ_i θ_j − φ_i φ_j) + h× (θ_i φ_j + φ_i θ_j), with θ and φ the
 * directions in which the polar angles from the orbit's axis grow.
 */

/** Stretching along θ (and squeezing along φ), and the same turned by 45°. */
export type Strain = readonly [plus: number, cross: number];

/** The way from the holes to somebody, and the two directions across it. */
export interface Polar {
  readonly p: Vec3;
  readonly theta: Vec3;
  readonly phi: Vec3;
}

/** Cosine and sine of the angle round the orbit's axis. Over the poles any would do: there it is −y. */
export function around([x, y, z]: Vec3): [cos: number, sin: number] {
  const s = Math.hypot(x, y);
  return s > 1e-9 * Math.abs(z) ? [x / s, y / s] : [0, -1];
}

export function polar(at: Vec3): Polar {
  const r = Math.hypot(...at);
  const p = at.map((x) => x / r) as Vec3;
  const [c, d] = around(at);
  return { p, theta: [p[2] * c, p[2] * d, -Math.hypot(p[0], p[1])], phi: [-d, c, 0] };
}

/** The lasting part of h₊, times the distance, for a tilt ι of the orbit (its cosine): Favata 2010. */
export const memory = (t: number, cos: number): number =>
  (radiatedBy(t) * (1 - cos * cos) * (17 + cos * cos)) / (192 * Math.PI);

/**
 * The wave that somebody at `at` feels at time t. h₊ − i h× = h₂₂ Y₂₂ + h₂₂* Y₂₋₂, with the harmonics of
 * spin weight −2 (Favata 2010, eq. 2), and the memory on top. Higher harmonics add a few per cent for equal
 * masses and are left out.
 */
export function strain(t: number, at: Vec3, withMemory = true): Strain {
  const r = Math.hypot(...at);
  const cos = at[2] / r;
  const [c, s] = around(at);
  const angle = 2 * (wavePhase(t) - Math.atan2(s, c));
  const size = (-waveSize(t) * Math.sqrt(5 / (64 * Math.PI))) / r;
  const plus = size * 2 * (1 + cos * cos) * Math.cos(angle);
  const cross = size * 4 * cos * Math.sin(angle);
  return [plus + (withMemory ? memory(t, cos) / r : 0), cross];
}

/**
 * By how much the star in direction n is seen shifted: Book & Flanagan 2011 (arXiv:1009.4192), eq. 58,
 *
 *   δn = (n + p) (n·h·n) / 2(1 + p·n) − ½ h·n .
 *
 * It holds for stars much further away than a wave is long, and where the wave is as good as flat. Only
 * the wave that is passing you right now counts, not what it did to the light on its way.
 */
export function shift(n: Vec3, { p, theta, phi }: Polar, [plus, cross]: Strain): Vec3 {
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const [a, b] = [dot(n, theta), dot(n, phi)];
  const along = plus * (a * a - b * b) + 2 * cross * a * b;
  const k = along / (2 * Math.max(1 + dot(p, n), 1e-6));
  const [u, v] = [plus * a + cross * b, cross * a - plus * b];
  return n.map((x, i) => k * (x + p[i]) - 0.5 * (u * theta[i] + v * phi[i])) as Vec3;
}

/** The largest shift of any star for a wave this strong: half the stretching, for stars beside it. */
export function largestShift([plus, cross]: Strain): number {
  return Math.hypot(plus, cross) / 2;
}
