/**
 * The jets of a spinning black hole, after Blandford & Znajek 1977: the hole turns the magnetic field
 * lines that thread it, and they fling plasma out along the spin axis. Units of the mass (M = 1).
 *
 * The light comes from the jet's wall, the field line that leaves the horizon at the equator, so
 * everything here is a function of the Boyer–Lindquist radius r along that line. The lower jet is
 * the mirror image of the upper one. The model is the one of Gelles et al. 2025 (arXiv:2410.00954):
 *
 * - Shape: field lines are ψ = r^p (1 − cos θ) = const, p = 0.75, within about 10 % of the full
 *   force-free solution (Tchekhovskoy et al. 2008) and as wide as simulated jets.
 * - Rotation: the field is regular on the horizon (Znajek's condition, Znajek 1977) only for one rate Ω_F.
 * - Speed: E × B drift plus a slide along the line, like a bead on a turning wire. The energy in the
 *   turning frame, −u·(∂_t + Ω_F ∂_φ), is conserved, from rest at the stagnation surface: below it
 *   the plasma falls in, above it flows out. A ceiling stands for the plasma's own weight.
 *
 * Fields and velocities are first worked out in the orthonormal frame of the zero-angular-momentum
 * observers ("ZAMO"), where E = −v_rot × B with v_rot = (Ω_F − ω) √g_φφ / α along φ.
 */
import { horizon } from "./kerr";
import { wallPath } from "./knots";

/** Exponent p of the field's shape. */
export const JET_P = 0.75;
/** The light is a power law in frequency, F_ν ∝ ν^−α. M87's jet has 0.7 to 1 up to visible light. */
export const JET_ALPHA = 0.7;
/** The Lorentz factor that the plasma is held below, if not chosen: within 100 M simulated jets are no faster. */
export const JET_GAMMA = 3;
/**
 * Below this radius (M) the jet is still filling up with plasma: density × 1 − exp(−r² / 2 r₀²), as Broderick
 * & Loeb 2009 (arXiv:0812.0366, eq. 13) have it for M87.
 */
const FILLED = 10;
/**
 * The light also fades as r^−q, fitted: with it M87's jet, seen from 17° off its axis and held below a Lorentz
 * factor of 3, falls off as z^−1.8 along its length, as observed (quoted by Broderick & Loeb 2009).
 */
const FADING = 0.5;
/**
 * The jet's light fades out at this radius (M). Near the hole that is where the scene ends. M87's jet
 * keeps this shape out to about 4·10⁵ M (Nakamura et al. 2018, arXiv:1810.09963), and Zhang et al. 2026
 * (arXiv:2607.01820) draw a steady jet of this kind out to 10⁵ M.
 */
export const JET_REACH = 150;

/** Metric functions in Boyer–Lindquist coordinates. */
interface Frame {
  sigma: number;
  delta: number;
  /** √g_φφ */
  ring: number;
  /** Rate at which the hole drags the ZAMOs round. */
  omega: number;
  /** Lapse: a ZAMO's proper time per time far away. */
  alpha: number;
}

function frame(a: number, r: number, theta: number): Frame {
  const s2 = Math.sin(theta) ** 2;
  const sigma = r * r + a * a * (1 - s2);
  const delta = r * r - 2 * r + a * a;
  const A = (r * r + a * a) ** 2 - a * a * delta * s2;
  return {
    sigma,
    delta,
    ring: Math.sqrt((A * s2) / sigma),
    omega: (2 * a * r) / A,
    alpha: Math.sqrt((sigma * delta) / A),
  };
}

/** Rate at which the horizon turns. */
export function horizonRate(a: number): number {
  return a / (2 * horizon(a));
}

/**
 * Rate Ω_F at which the wall's field line turns. Znajek's condition Δ B^φ / B^r → 2 r₊ (Ω_F − Ω_H)
 * on the horizon, solved for this field at the equator. Tends to Ω_H / 3 for a slow spin.
 */
export function fieldLineRate(a: number): number {
  return horizonRate(a) / (1 + horizon(a));
}

/** Angle of the wall from the spin axis at radius r. */
export function wallAngle(a: number, r: number): number {
  return Math.acos(1 - Math.pow(horizon(a) / r, JET_P));
}

/**
 * Power of the jets relative to the flux on the hole squared, in units of κ/4π (Tchekhovskoy et al.
 * 2010, eq. 9, good up to the fastest spins). Zero without spin.
 */
export function jetPower(a: number): number {
  const w2 = horizonRate(a) ** 2;
  return w2 * (1 + 1.38 * w2 - 9.2 * w2 * w2);
}

/** The field on the wall for a ZAMO, (r, θ, φ), and the speed of the turning field line. */
function wallField(a: number, r: number) {
  const theta = wallAngle(a, r);
  const f = frame(a, r, theta);
  const rate = fieldLineRate(a);
  const s = Math.sin(theta);
  const flux = Math.pow(r, JET_P);
  const open = 1 - Math.cos(theta);
  const psi = flux * open;
  const b: Vec3 = [
    (f.alpha * Math.sqrt(f.sigma / f.delta) * flux) / f.sigma,
    (-f.alpha * Math.sqrt(f.sigma) * JET_P * psi) / (r * f.sigma * s),
    (-2 * f.alpha * f.ring * psi * rate) / (f.delta * s * s),
  ];
  return { f, b, turning: ((rate - f.omega) * f.ring) / f.alpha };
}

type Vec3 = [number, number, number];
export type Vec4 = [number, number, number, number];

const dot3 = (u: Vec3, v: Vec3) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];

/** −g(χ, χ) for χ = ∂_t + Ω_F ∂_φ: positive where something at rest on the field line can be. */
export function corotation(a: number, r: number): number {
  const { f, turning } = wallField(a, r);
  return f.alpha ** 2 * (1 - turning ** 2);
}

/** Radius on the wall where the plasma neither falls in nor flows out: `corotation` peaks. */
export function stagnationRadius(a: number): number {
  // In ln r the peak is single; golden-section search.
  let [lo, hi] = [Math.log(horizon(a) * 1.0001), Math.log(1e4)];
  const g = (Math.sqrt(5) - 1) / 2;
  for (let i = 0; i < 80; i++) {
    const m1 = hi - g * (hi - lo);
    const m2 = lo + g * (hi - lo);
    if (corotation(a, Math.exp(m1)) > corotation(a, Math.exp(m2))) hi = m2;
    else lo = m1;
  }
  return Math.exp((lo + hi) / 2);
}

/** The plasma on the wall at one radius. Vectors are contravariant, Boyer–Lindquist (t, r, θ, φ). */
export interface WallPlasma {
  u: Vec4;
  /** The magnetic field in the plasma's own frame. */
  b: Vec4;
  /** Lorentz factor for a ZAMO. */
  gamma: number;
}

/**
 * The plasma's motion on the wall of a hole with spin a > 0, with Lorentz factors far out held
 * below `gammaMax` (Infinity: the plasma weighs nothing).
 */
export function wallPlasma(a: number, gammaMax: number): (r: number) => WallPlasma {
  const rest = stagnationRadius(a);
  const energy2 = corotation(a, rest);
  const turnRest = wallField(a, rest).turning ** 2;
  // u² of the plasma at rest on the line; only what it gains above that is held back.
  const uRest2 = turnRest / (1 - turnRest);
  const room = Math.max(gammaMax * gammaMax - 1 - uRest2, 0.05);
  return (r) => {
    const { f, b, turning } = wallField(a, r);
    // v = v_rot φ̂ + κB with (γ α (1 − v·v_rot))² = energy², a quadratic for κ. The larger root
    // flows out, the smaller falls in; they meet at the stagnation radius.
    const n = 1 - turning * turning;
    const q = b[2] * turning;
    const a2 = f.alpha * f.alpha;
    const A = a2 * q * q + energy2 * dot3(b, b);
    const B = q * (energy2 - a2 * n);
    const C = n * (a2 * n - energy2);
    const root = Math.sqrt(Math.max(B * B - A * C, 0));
    const kappa = (-B + (r > rest ? root : -root)) / A;
    let v: Vec3 = [kappa * b[0], kappa * b[1], turning + kappa * b[2]];
    const v2 = dot3(v, v);
    let u2 = v2 / (1 - v2);
    if (r > rest) {
      const gain = Math.max(u2 - uRest2, 0);
      const held = uRest2 + gain / (1 + gain / room);
      if (held < u2) {
        const k = Math.sqrt(held / (1 + held) / v2);
        v = [k * v[0], k * v[1], k * v[2]];
        u2 = held;
      }
    }
    const gamma = Math.sqrt(1 + u2);
    const bt = gamma * dot3(v, b);
    // From the ZAMO's frame to coordinates.
    const toCoords = (t: number, w: Vec3): Vec4 => [
      t / f.alpha,
      w[0] * Math.sqrt(f.delta / f.sigma),
      w[1] / Math.sqrt(f.sigma),
      w[2] / f.ring + (t * f.omega) / f.alpha,
    ];
    return {
      u: toCoords(gamma, v.map((x) => gamma * x) as Vec3),
      b: toCoords(bt, b.map((x, i) => x / gamma + bt * v[i]) as Vec3),
      gamma,
    };
  };
}

/** Length of a contravariant spacelike Boyer–Lindquist vector on the wall. */
export function wallNorm2(a: number, r: number, u: Vec4, v: Vec4 = u): number {
  const f = frame(a, r, wallAngle(a, r));
  const spin = (w: Vec4) => f.ring * (w[3] - f.omega * w[0]);
  return (
    -f.alpha * f.alpha * u[0] * v[0] +
    ((f.sigma / f.delta) * u[1] * v[1] + f.sigma * u[2] * v[2]) +
    spin(u) * spin(v)
  );
}

/**
 * Light given off per length by the wall's plasma, seen across the field in its own frame: n b^(1+α)
 * with electrons n ∝ b² that fill it up (Broderick & Loeb 2009), times the fitted r^−q and a fade-out. Scaled so that
 * at 10 M it is the jet's power, relative to that of a hole with spin 0.94.
 */
export function wallEmission(
  a: number,
  plasma: (r: number) => WallPlasma,
  reach = JET_REACH,
): (r: number) => number {
  const raw = (r: number) =>
    Math.pow(wallNorm2(a, r, plasma(r).b), (3 + JET_ALPHA) / 2) *
    -Math.expm1(-0.5 * (r / FILLED) ** 2) *
    Math.pow(r / 10, -FADING);
  const scale = jetPower(a) / jetPower(0.94) / raw(10);
  return (r) => scale * raw(r) * Math.exp(-((r / reach) ** 2));
}

/** Rows of `jetTable`, and the radii (M) it covers besides the horizon. */
export const JET_ROWS = 1024;
/** The table's end, against the radius where the light fades. */
const TABLE_END = 3;

/** Where the table's rows lie: ln r of the first, and rows per unit of ln r. */
export function jetGrid(a: number, reach = JET_REACH): [number, number] {
  const first = Math.log(horizon(a) * 1.005);
  return [first, (JET_ROWS - 1) / (Math.log(TABLE_END * reach) - first)];
}

/**
 * The wall's plasma for the shader (`JetRow` in wgsl/kerr.wgsl), evenly in ln r. The t and φ parts of
 * u and of the unit vector along b grow as 1/Δ at the horizon, so they are stored times Δ.
 */
export function jetTable(
  a: number,
  gammaMax: number,
  reach = JET_REACH,
): Float32Array<ArrayBuffer> {
  const out = new Float32Array(JET_ROWS * 12);
  const [first, density] = jetGrid(a, reach);
  const plasma = wallPlasma(a, gammaMax);
  const light = wallEmission(a, plasma, reach);
  const radii = Array.from({ length: JET_ROWS }, (_, i) => Math.exp(first + i / density));
  const path = wallPath(stagnationRadius(a), plasma, radii);
  radii.forEach((r, i) => {
    const { u, b } = plasma(r);
    const delta = r * r - 2 * r + a * a;
    const size = Math.sqrt(wallNorm2(a, r, b));
    out.set([u[0] * delta, u[1], u[2], u[3] * delta], 12 * i);
    out.set([(b[0] * delta) / size, b[1] / size, b[2] / size, (b[3] * delta) / size], 12 * i + 4);
    out.set([light(r), path[i].time, path[i].angle, path[i].lit], 12 * i + 8);
  });
  return out;
}
