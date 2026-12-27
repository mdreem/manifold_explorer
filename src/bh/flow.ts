/**
 * The thick, hot, see-through gas around a hole that is fed slowly (a radiatively inefficient flow),
 * in the state in which holes have strong jets: it brings in so much magnetic field that the field
 * holds it back (a "magnetically arrested disc"). Units of the mass (M = 1).
 *
 * - Motion: between orbiting and falling freely from rest, fitted to simulations of such flows
 *   (Bhusal et al. 2026, arXiv:2607.21852, eqs. 7–9 and table 1; the simulations are those of
 *   Narayan et al. 2022, arXiv:2108.12380). The blend is that of Pu et al. 2016, arXiv:1608.03035,
 *   whose weight does not depend on the radius. It goes down to the horizon with no edge at the ISCO.
 * - Density: what keeps the inflow of mass the same at every radius.
 * - Height: typically 0.3 of the radius outside, half as much near the hole, where the jets' field
 *   squeezes it (Narayan et al. 2022; Singh et al. 2026, arXiv:2605.09326).
 * - Light: synchrotron light of electrons with a temperature (the fit of Mahadevan et al.
 *   1996, eq. 29, as in Dexter 2016, arXiv:1602.03184, eq. A18), θ_e ∝ r^−0.84 (Broderick et al. 2011,
 *   for the models of Yuan et al. 2003) and B² ∝ density / r (Broderick et al. 2011).
 * - Absorption: Kirchhoff's law, α = j / B(T), with j_ν = n e² ν I(ν/ν_c) / (2√3 c θ_e²) (Dexter 2016,
 *   eqs. A12 and A18).
 * - Feeding: a field that has grown as strong as it can has B² ∝ Ṁ, as the density does. The electrons'
 *   temperature is left as it is, though above about 3·10⁻⁷ of the Eddington rate they start to cool by
 *   their own light (Singh et al. 2025, arXiv:2412.11440, whose Eddington rate is a tenth of ours).
 */
import { cie, spectrumRgb } from "./blackbody";
import { horizon, isco, keplerOmega } from "./kerr";
import { iscoConstants } from "./plunge";

/** What may be set about the gas. */
export interface Flow {
  /** The share of free fall in its motion, far out; the rest is orbiting. */
  readonly infall: number;
  /** Mean height over the equator there, as a share of the radius. */
  readonly height: number;
  /** Mass that falls in per time, as a share of the Eddington rate L_Edd / (0.1 c²). */
  readonly feeding: number;
}
/** The fit to the simulations (Bhusal et al. 2026), and a height that is typical for them. */
export const TYPICAL_FLOW: Flow = { infall: 0.05, height: 0.3, feeding: 1e-6 };
/** Fall-off of the electrons' temperature with the radius. */
const COOLING = 0.84;
/** Where temperature and field are given (M), and the light is normalised. */
export const FLOW_RADIUS = 5;
/**
 * Magnetic field there (gauss) for a hole of 10 Suns with the typical feeding, thin enough to see
 * through in visible light. A heavier hole has a weaker field and glows at longer waves.
 */
const FIELD = 3e5;
/** G M / c² of 10 Suns (cm), and the Eddington rate of such a hole (g/s). */
const LENGTH = 1.477e6;
const EDDINGTON = 1.4e19;
/** m_e c² / k (K). */
export const ELECTRON = 5.93e9;
/** e / (2π m_e c), Hz per gauss. */
const GYRATION = 2.8e6;

/** How the gas moves at the radius r: u^r and dφ/dt (Boyer–Lindquist), the same at every height. */
export function flowMotion(
  a: number,
  r: number,
  { infall }: Flow = TYPICAL_FLOW,
): { ur: number; omega: number } {
  const edge = isco(a);
  const { energy, spin } = iscoConstants(a);
  const s = r * r + a * a;
  const delta = s - 2 * r;
  let [ur, omega] = [0, keplerOmega(a, r)];
  if (r < edge) {
    const l = spin / energy;
    const h = (2 * r - a * l) / delta;
    ur = -Math.sqrt(2 / (3 * edge)) * Math.pow(edge / r - 1, 1.5);
    omega = (l + a * h) / (r * r + 2 * r * (1 + h));
  }
  const falling = 1 - (1 - infall) / (1 + Math.exp(-(r - edge) / edge));
  const urFall = -Math.sqrt(2 * r * s) / (r * r);
  const omegaFall = (2 * a * r) / (s * s - a * a * delta);
  return { ur: ur + falling * (urFall - ur), omega: omega + falling * (omegaFall - omega) };
}

/** 4-velocity (t, r, φ) at r and cos θ, Boyer–Lindquist: the motion above, with length −1. */
export function flowVelocity(
  a: number,
  r: number,
  c: number,
  flow?: Flow,
): [number, number, number] {
  const { ur, omega } = flowMotion(a, r, flow);
  const s2 = 1 - c * c;
  const sigma = r * r + a * a * c * c;
  const delta = r * r - 2 * r + a * a;
  const A = (r * r + a * a) ** 2 - a * a * delta * s2;
  const slip = omega - (2 * a * r) / A;
  const ut = Math.sqrt(
    (1 + (sigma / delta) * ur * ur) / ((sigma * delta) / A - ((A * s2) / sigma) * slip * slip),
  );
  return [ut, ur, ut * omega];
}

/** Mean height of the gas over the equator, as a share of the radius: near the hole half as much. */
export function flowHeight(r: number, { height }: Flow = TYPICAL_FLOW): number {
  return 0.5 * height * (1 + (r * r) / (r * r + 64));
}

/** Width of its density over cos θ, a normal distribution: its mean distance from the middle is √(2/π) of it. */
export function flowWidth(r: number, flow?: Flow): number {
  return flowHeight(r, flow) * Math.sqrt(Math.PI / 2);
}

/** Density in the equator's plane, 1 at FLOW_RADIUS. */
export function flowDensity(a: number, r: number, flow?: Flow): number {
  const raw = (q: number) => 1 / (q * q * -flowMotion(a, q, flow).ur * flowHeight(q, flow));
  return raw(r) / raw(FLOW_RADIUS);
}

/** Light per length there, over ν I(ν / ν_c), for a density of 1 at FLOW_RADIUS. */
function flowLight(a: number, r: number, flow?: Flow): number {
  return flowDensity(a, r, flow) * Math.pow(r, 2 * COOLING);
}

/** Critical frequency (Hz) of the electrons' light at r, for their temperature (K) at FLOW_RADIUS. */
export function criticalFrequency(a: number, r: number, temperature: number, flow?: Flow): number {
  const { feeding } = flow ?? TYPICAL_FLOW;
  const more = feeding / TYPICAL_FLOW.feeding;
  const field = FIELD * Math.sqrt((more * flowDensity(a, r, flow) * FLOW_RADIUS) / r);
  const theta = (temperature / ELECTRON) * Math.pow(r / FLOW_RADIUS, -COOLING);
  // The mean of sin θ_B over all directions is π/4.
  return 1.5 * GYRATION * field * (Math.PI / 4) * theta * theta;
}

/** Shape of the light of electrons with a temperature, against x = ν / ν_c. */
export function thermalSynchrotron(x: number): number {
  const q = Math.cbrt(1 / x);
  return 2.5651 * (1 + 1.92 * q + 0.9977 * q * q) * Math.exp(-1.8899 / q);
}

const LIGHT_NM = 2.99792458e17;

/** Linear sRGB of that light, j_ν ∝ ν I(ν / ν_c), up to one constant. */
export function synchrotronRgb(critical: number): [number, number, number] {
  // Per wavelength: |dν/dλ| ∝ λ⁻².
  return spectrumRgb(
    (l) => 1e-3 * (550 / l) ** 3 * thermalSynchrotron(LIGHT_NM / l / critical),
  ).map((c) => Math.max(c, 0)) as [number, number, number];
}

// cgs units.
const C = 2.998e10;
const PLANCK = 6.626e-27;
const BOLTZMANN = 1.3807e-16;
const CHARGE = 4.8032e-10;
const PROTON = 1.6726e-24;
/** Temperature of the Sun's surface (K). */
const SUN = 5772;

/**
 * How strongly the gas in the equator's plane absorbs, per M: the depth of a length M for the frequency
 * ν is this times I(x) / x, with x = ν / ν_c. Visible light has far less energy than such electrons,
 * so that B(T) ∝ ν² T.
 */
export function flowAbsorption(a: number, r: number, temperature: number, flow?: Flow): number {
  const { feeding } = flow ?? TYPICAL_FLOW;
  // What falls through a sphere: density ∝ exp(−½ (cos θ / width)²).
  const area = (2 * Math.PI) ** 1.5 * flowWidth(FLOW_RADIUS, flow) * (FLOW_RADIUS * LENGTH) ** 2;
  const speed = -flowMotion(a, FLOW_RADIUS, flow).ur * C;
  const n = (flowDensity(a, r, flow) * feeding * EDDINGTON) / (area * speed * PROTON);
  const t = temperature * Math.pow(r / FLOW_RADIUS, -COOLING);
  const theta = t / ELECTRON;
  const critical = criticalFrequency(a, r, temperature, flow);
  const strength = (n * CHARGE ** 2 * C) / (4 * Math.sqrt(3) * BOLTZMANN * t * theta * theta);
  return (LENGTH * strength) / critical;
}

/** The share of its light that gets out of gas this deep, if the light starts evenly along the way. */
const escaping = (depth: number) => (depth > 1e-6 ? -Math.expm1(-depth) / depth : 1);

/**
 * How brightly the gas shines at its brightest, once gravity has dimmed it, on stretches of length r:
 * in the units of `flowTable`'s light before it is scaled, and in green against the Sun's surface.
 */
export function flowShine(
  a: number,
  temperature: number,
  flow: Flow = TYPICAL_FLOW,
): { peak: number; suns: number } {
  const [first, density] = flowGrid(a);
  const green = LIGHT_NM / 550;
  let [peak, suns] = [0, 0];
  for (let i = 0; i < FLOW_ROWS; i++) {
    const r = Math.exp(first + i / density);
    const g = Math.sqrt(r * r - 2 * r + a * a) / r;
    const critical = criticalFrequency(a, r, temperature, flow);
    const x = green / (g * critical);
    const depth = (r * flowAbsorption(a, r, temperature, flow) * thermalSynchrotron(x)) / x;
    const out = escaping(depth);
    peak = Math.max(peak, r * flowLight(a, r, flow) * g * luminance(g * critical) * out);
    const t = temperature * Math.pow(r / FLOW_RADIUS, -COOLING);
    const black =
      ((g * BOLTZMANN * t) / (PLANCK * green)) * Math.expm1((PLANCK * green) / (BOLTZMANN * SUN));
    suns = Math.max(suns, black * depth * out);
  }
  return { peak, suns };
}

/**
 * How much brighter the gas is than with the typical feeding. The picture is exposed for the gas, so
 * everything else has to be divided by this.
 */
export function flowBrightening(a: number, temperature: number, flow: Flow): number {
  const typical = { ...flow, feeding: TYPICAL_FLOW.feeding };
  const [now, then] = [flow, typical].map((f) => f.feeding * flowShine(a, temperature, f).peak);
  return now / then;
}

/** Luminance of the same light. */
function luminance(critical: number): number {
  let y = 0;
  for (let l = 380; l <= 780; l += 5)
    y += 2.5e-3 * cie(l)[1] * (550 / l) ** 3 * thermalSynchrotron(LIGHT_NM / l / critical);
  return y;
}

/**
 * Entries of `synchrotronTable`, evenly in ln ν_c, and the range they cover (Hz). It has to begin where
 * no visible light is left: further out than that the gas takes the first entry.
 */
export const HUES = 512;
export const HUE_RANGE = [1e10, 1e19] as const;

/** Wavelengths (nm) that stand for red, green and blue where the gas absorbs. */
const RGB_NM = [610, 550, 465] as const;

/**
 * By critical frequency for the shader (`Hue` in wgsl/kerr.wgsl), as vec4s: the light's colour, and
 * I(x) / x for red, green and blue, by which `flowAbsorption` has to be multiplied.
 */
export function synchrotronTable(): Float32Array<ArrayBuffer> {
  const [lo, hi] = HUE_RANGE.map(Math.log);
  const out = new Float32Array(HUES * 8);
  for (let i = 0; i < HUES; i++) {
    const critical = Math.exp(lo + ((hi - lo) * i) / (HUES - 1));
    out.set(synchrotronRgb(critical), 8 * i);
    const x = RGB_NM.map((nm) => LIGHT_NM / nm / critical);
    out.set(
      x.map((v) => thermalSynchrotron(v) / v),
      8 * i + 4,
    );
  }
  return out;
}

/** Rows of `flowTable`, and where the gas is cut off (M): its light has long faded there. */
export const FLOW_ROWS = 256;
export const FLOW_END = 80;

/** Where the table's rows lie: ln r of the first, and rows per unit of ln r. */
export function flowGrid(a: number): [number, number] {
  const first = Math.log(horizon(a) * 1.003);
  return [first, (FLOW_ROWS - 1) / (Math.log(FLOW_END) - first)];
}

/** No visible light is left from gas with a lower critical frequency (Hz) than this. */
const DARK = 4e11;

/**
 * How many rows of `flowTable` a camera needs that sees light with up to `blue` times its energy far
 * away. The critical frequency falls outwards, and further out the gas is dark. A factor of 2 more
 * covers the gas's own motion.
 */
export function flowRows(table: ArrayLike<number>, blue: number): number {
  const least = Math.log(DARK / (2 * blue));
  let rows = FLOW_ROWS;
  while (rows > 2 && table[8 * (rows - 2) + 2] < least) rows--;
  return rows;
}

/**
 * The gas for the shader (`FlowRow` in wgsl/kerr.wgsl), evenly in ln r: u^r, dφ/dt, ln ν_c, the
 * width of its density over cos θ, and light and absorption (`flowAbsorption`) per length in the
 * equator's plane. The light is scaled so that a stretch of length r is 1 at its brightest, once
 * gravity has dimmed it: an automatic exposure.
 */
export function flowTable(a: number, temperature: number, flow?: Flow): Float32Array<ArrayBuffer> {
  const out = new Float32Array(FLOW_ROWS * 8);
  const [first, density] = flowGrid(a);
  const { peak } = flowShine(a, temperature, flow);
  for (let i = 0; i < FLOW_ROWS; i++) {
    const r = Math.exp(first + i / density);
    const { ur, omega } = flowMotion(a, r, flow);
    const critical = criticalFrequency(a, r, temperature, flow);
    const light = flowLight(a, r, flow) / peak;
    const absorption = flowAbsorption(a, r, temperature, flow);
    out.set([ur, omega, Math.log(critical), flowWidth(r, flow), light, absorption], 8 * i);
  }
  return out;
}
