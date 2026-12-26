/**
 * Colour of black-body light, for the accretion disc and a star's surface. Planck's law is
 * integrated against the CIE 1931 colour-matching functions (the multi-lobe fit of Wyman,
 * Sloan & Shirley 2013, as in gr_raytracer's light/color.rs) and converted to linear sRGB.
 * A Doppler or gravitational shift by g turns black-body light of temperature T into
 * black-body light of temperature g·T, so one table over T covers every shift.
 */

function lobe(l: number, mu: number, s1: number, s2: number): number {
  const t = (l - mu) / (l < mu ? s1 : s2);
  return Math.exp(-0.5 * t * t);
}

export function cie(l: number): [number, number, number] {
  return [
    1.056 * lobe(l, 599.8, 37.9, 31.0) +
      0.362 * lobe(l, 442.0, 16.0, 26.7) -
      0.065 * lobe(l, 501.1, 20.4, 26.2),
    0.821 * lobe(l, 568.8, 46.9, 40.5) + 0.286 * lobe(l, 530.9, 16.3, 31.1),
    1.217 * lobe(l, 437.0, 11.8, 36.0) + 0.681 * lobe(l, 459.0, 26.0, 13.8),
  ];
}

/** Planck spectral radiance B_λ(T), up to a constant; λ in nm. */
function planck(lnm: number, T: number): number {
  const l = lnm * 1e-9;
  const c2 = 1.438776877e-2; // h c / k, m·K
  return 1 / (l ** 5 * Math.expm1(c2 / (l * T)));
}

/** Linear sRGB of light with the spectral radiance `spectrum` per wavelength (nm). */
export function spectrumRgb(spectrum: (l: number) => number): [number, number, number] {
  let X = 0,
    Y = 0,
    Z = 0;
  for (let l = 380; l <= 780; l += 2) {
    const b = spectrum(l);
    const [x, y, z] = cie(l);
    X += b * x;
    Y += b * y;
    Z += b * z;
  }
  return [
    3.2406 * X - 1.5372 * Y - 0.4986 * Z,
    -0.9689 * X + 1.8758 * Y + 0.0415 * Z,
    0.0557 * X - 0.204 * Y + 1.057 * Z,
  ];
}

/** Linear sRGB of black-body light at temperature T (kelvin), absolute up to one constant. */
export function blackbodyRgb(T: number): [number, number, number] {
  return spectrumRgb((l) => 1e-20 * planck(l, T));
}

/** Linear sRGB of a power law in frequency, F_ν ∝ ν^−α (so F_λ ∝ λ^(α−2)), with luminance 1. */
export function powerLawRgb(alpha: number): [number, number, number] {
  const [r, g, b] = spectrumRgb((l) => Math.pow(l / 550, alpha - 2));
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return [r / y, g / y, b / y];
}

export const LUT_MIN_T = 500;
export const LUT_MAX_T = 100000;
export const LUT_SIZE = 256;

/**
 * Table of linear sRGB at temperatures spaced evenly in log T from LUT_MIN_T to LUT_MAX_T, as
 * vec4s (rgb, 0). Negative components (outside the sRGB gamut) are clipped.
 */
export function blackbodyTable(): Float32Array {
  const out = new Float32Array(LUT_SIZE * 4);
  const l0 = Math.log(LUT_MIN_T),
    l1 = Math.log(LUT_MAX_T);
  for (let i = 0; i < LUT_SIZE; i++) {
    const T = Math.exp(l0 + ((l1 - l0) * i) / (LUT_SIZE - 1));
    const rgb = blackbodyRgb(T);
    for (let c = 0; c < 3; c++) out[4 * i + c] = Math.max(0, rgb[c]);
  }
  return out;
}
