import { cie } from "../bh/blackbody";

/**
 * What a sunlit, painted surface looks like once its light is Doppler shifted.
 *
 * A shift by D = ν_seen / ν_emitted moves light that left at λ' = D·λ to the wavelength λ that
 * the eye sees, and changes its spectral radiance to L(λ) = D⁵ · I(λ') · R(λ'), with sunlight I
 * and the surface's reflectance R. Three numbers (r, g, b) do not fix R, so it has to be
 * guessed. This is the guess, a five-band model:
 *
 *   R(λ) = r·ρ_r(λ) + g·ρ_g(λ) + b·ρ_b(λ) + ir·ρ_ir(λ) + uv·ρ_uv(λ),
 *
 * smooth bands that add up to 1 at every wavelength, so grey stays grey. What lies beyond the
 * visible (ir, uv) comes from the material: see MATERIAL_BANDS. The picture is linear in the five
 * numbers, so for each D it is a small matrix, and a table over D holds every shift. At D = 1
 * the matrix is exactly the identity: an observer at rest sees the painted colours.
 */

/** Smallest and largest shift in the table, evenly spaced in log D. */
export const SHIFT_MIN = 1 / 24;
export const SHIFT_MAX = 24;
export const SHIFT_STEPS = 512;
/** vec4s per shift: the columns for r, g, b, ir, uv and the blue of the sky. */
export const SHIFT_ROWS = 5;

/** Edges of the bands (nm), and how softly one passes into the next. */
const EDGES = { uv: 395, blue: 490, green: 580, ir: 710 } as const;
const SOFT = 12;

const step = (l: number, edge: number): number => 1 / (1 + Math.exp(-(l - edge) / SOFT));

/** The bands r, g, b, ir, uv at wavelength l (nm). They add up to 1. */
export function bands(l: number): [number, number, number, number, number] {
  const [a, b, c, d] = [EDGES.uv, EDGES.blue, EDGES.green, EDGES.ir].map((e) => step(l, e));
  // Nested rather than differences of steps, so that no band is ever negative.
  return [a * b * c * (1 - d), a * b * (1 - c), a * (1 - b), a * b * c * d, 1 - a];
}

const SUN_KELVIN = 5778;

/**
 * Logarithm of sunlight on the ground at wavelength l (nm): the black body of the sun's surface
 * behind the ozone layer, which lets next to nothing through below 300 nm. The bands that water
 * vapour takes out of the infrared are left out.
 */
export function logSunlight(l: number): number {
  const x = 1.438776877e7 / (l * SUN_KELVIN);
  const planck = -5 * Math.log(l / 550) - (x > 30 ? x : Math.log(Math.expm1(x)));
  const u = (l - 312) / 5;
  const ozone = u < -30 ? u : -Math.log1p(Math.exp(-u));
  return planck + ozone;
}

type Rgb = [number, number, number];

const toSrgb = ([X, Y, Z]: Rgb): Rgb => [
  3.2406 * X - 1.5372 * Y - 0.4986 * Z,
  -0.9689 * X + 1.8758 * Y + 0.0415 * Z,
  0.0557 * X - 0.204 * Y + 1.057 * Z,
];

export const luminance = (c: ArrayLike<number>): number =>
  0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/**
 * Linear sRGB of sunlight that a surface of reflectance `r` sends back, shifted by D, divided by
 * exp(`logScale`): far down the shifts the light is too faint for a plain number.
 */
function shifted(D: number, r: (l: number) => number, logScale: number): Rgb {
  const xyz: Rgb = [0, 0, 0];
  for (let l = 380; l <= 780; l += 2) {
    const light = Math.exp(logSunlight(D * l) + 5 * Math.log(D) - logScale) * r(D * l);
    cie(l).forEach((c, i) => (xyz[i] += light * c));
  }
  return toSrgb(xyz);
}

const peak = (D: number): number => {
  let m = -Infinity;
  for (let l = 400; l <= 700; l += 10) m = Math.max(m, logSunlight(D * l) + 5 * Math.log(D));
  return m;
};

function inverse3(m: readonly Rgb[]): Rgb[] {
  const [a, b, c] = m;
  const cross = (u: Rgb, v: Rgb): Rgb => [
    u[1] * v[2] - u[2] * v[1],
    u[2] * v[0] - u[0] * v[2],
    u[0] * v[1] - u[1] * v[0],
  ];
  const rows = [cross(b, c), cross(c, a), cross(a, b)];
  const det = a[0] * rows[0][0] + a[1] * rows[0][1] + a[2] * rows[0][2];
  // Rows of the inverse of a matrix given by columns, returned as columns.
  return [0, 1, 2].map((j) => rows.map((r) => r[j] / det) as Rgb);
}

const apply = (m: readonly Rgb[], v: Rgb): Rgb =>
  [0, 1, 2].map((i) => m[0][i] * v[0] + m[1][i] * v[1] + m[2][i] * v[2]) as Rgb;

/** Rayleigh scattering: the sky's blue, relative to green light (ozone takes what is below 250 nm). */
const rayleigh = (l: number): number => (550 / Math.max(l, 250)) ** 4;

/** Everything about one shift, before scaling to the picture at rest. */
function raw(D: number): { columns: Rgb[]; logScale: number } {
  const logScale = peak(D);
  const columns = [0, 1, 2, 3, 4].map((i) => shifted(D, (l) => bands(l)[i], logScale));
  columns.push(shifted(D, rayleigh, logScale));
  return { columns, logScale };
}

const REST = raw(1);
const WHITE: Rgb = [0, 1, 2].map((i) =>
  REST.columns.slice(0, 5).reduce((s, c) => s + c[i], 0),
) as Rgb;
const balanced = (c: Rgb): Rgb => c.map((x, i) => x / WHITE[i]) as Rgb;
const REST_COLUMNS = REST.columns.map(balanced);
/** Turns wanted colours at rest into weights of the bands r, g, b. */
const UNMIX = inverse3(REST_COLUMNS.slice(0, 3));
const SKY_AT_REST = luminance(REST_COLUMNS[5]);

export interface Shift {
  /** Linear sRGB per unit of r, g, b, ir, uv and sky, divided by `white`. */
  readonly columns: readonly Rgb[];
  /** Logarithm of the luminance of a white surface, 0 at rest. */
  readonly logWhite: number;
}

/** The colours of light shifted by D. */
export function shiftOf(D: number): Shift {
  const r = raw(D);
  const seen = r.columns.map(balanced);
  // Bands r, g, b as weights that give the painted colour at rest; ir and uv, a little of which
  // is visible, without what they would add there.
  const rgb = [0, 1, 2].map((j) => apply(seen, UNMIX[j]));
  const beyond = [3, 4].map((j) => {
    const added = apply(rgb, REST_COLUMNS[j]);
    return seen[j].map((x, i) => x - added[i]) as Rgb;
  });
  const sky = seen[5].map((x) => x / SKY_AT_REST) as Rgb;
  const white = luminance([0, 1, 2].map((i) => [...rgb, ...beyond].reduce((s, c) => s + c[i], 0)));
  return {
    columns: [...rgb, ...beyond, sky].map((c) => c.map((x) => x / white) as Rgb),
    logWhite: Math.log(white) + r.logScale - REST.logScale,
  };
}

/**
 * The table for the shader, a picture with SHIFT_STEPS columns and SHIFT_ROWS rows of four numbers.
 * The colours of the bands r, g, b, uv and the sky are the first three of each row; the last ones
 * are log white, and the colour of the band ir. Things without a sky in them need four rows only.
 */
export function shiftRows(): Float32Array<ArrayBuffer> {
  const out = new Float32Array(4 * SHIFT_ROWS * SHIFT_STEPS);
  for (let i = 0; i < SHIFT_STEPS; i++) {
    const { columns, logWhite } = shiftOf(shiftAt(i));
    const [r, g, b, ir, uv, sky] = columns;
    [
      [...r, logWhite],
      [...g, ir[0]],
      [...b, ir[1]],
      [...uv, ir[2]],
      [...sky, 0],
    ].forEach((texel, row) => out.set(texel, 4 * (row * SHIFT_STEPS + i)));
  }
  return out;
}

export const shiftAt = (i: number): number =>
  SHIFT_MIN * (SHIFT_MAX / SHIFT_MIN) ** (i / (SHIFT_STEPS - 1));

/**
 * How bright a material is beyond the visible, as a multiple of its visible luminance: near
 * infrared (about 0.7–1.5 µm) and ultraviolet (300–400 nm). Typical values, rounded:
 * leaves are dark to the eye but reflect about half the infrared (the "red edge"); textile dyes
 * hardly absorb it; the titanium dioxide in white paint swallows the ultraviolet.
 */
export const MATERIAL_BANDS = {
  neutral: [1, 1],
  leaves: [6, 0.5],
  bark: [2, 0.5],
  brick: [1.8, 0.4],
  paint: [0.95, 0.12],
  mineral: [1.2, 0.7],
  asphalt: [1.4, 0.8],
  glass: [0.8, 0.8],
  cloth: [2.5, 0.5],
  lamp: [0, 0],
} as const satisfies Record<string, readonly [number, number]>;

export type Bands =
  | readonly [infrared: number, ultraviolet: number]
  | readonly [infrared: number, ultraviolet: number, ground: 1];
