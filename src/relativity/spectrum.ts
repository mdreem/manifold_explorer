import { cie } from "../bh/blackbody";
import measured from "./sunlight.json";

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
 *
 * I is the standard spectrum of sunlight at the ground (ASTM G173-03), with the bands that ozone,
 * oxygen and water vapour take out, and so is the light of the sky. From about 4 µm on, things
 * send out more light by their own warmth than they reflect; from ahead, that becomes visible
 * at D ≈ 7. See `logHeat`.
 *
 * A thing that moves itself gets light that is already shifted, by D_in, and sends it on shifted
 * by D: L(λ) = D⁵ · D_in³ · I(D_in·D·λ) · R(D·λ). See `movingRows`.
 */

/** Smallest and largest shift in the table, evenly spaced in log D. */
export const SHIFT_MIN = 1 / 24;
export const SHIFT_MAX = 24;
export const SHIFT_STEPS = 512;
/** vec4s per shift: the columns for r, g, b, ir, uv, the light of the sky and that of warmth, and shade. */
export const SHIFT_ROWS = 7;

/** The table for moving things: the shift of both ways together, and that of the way in. */
export const MOVING_STEPS = 256;
const STEP_BOTH = Math.log(SHIFT_MAX / SHIFT_MIN) / (MOVING_STEPS - 1);
/** Steps of the way in are this many steps of both, so that the way out falls on the same grid. */
const COARSER = 3;
const IN_EACH_WAY = 25;
export const MOVING_IN_STEPS = 2 * IN_EACH_WAY + 1;
export const MOVING_ROWS = 4;
/** Largest shift on the way in: that of something at 0.955 c. */
export const MOVING_IN_LOG_MAX = IN_EACH_WAY * COARSER * STEP_BOTH;

/** Edges of the bands (nm), and how softly one passes into the next. */
const EDGES = { uv: 395, blue: 490, green: 580, ir: 710 } as const;
const SOFT = 12;

const step = (l: number, edge: number): number => 1 / (1 + Math.exp(-(l - edge) / SOFT));

/**
 * What is left of the near infrared's reflectance at wavelength l: from about 2.7 µm on, the water
 * and the hydroxyl in nearly everything absorb, so that paint, stone and leaves are all dark.
 */
const DARK = 0.07;
/** What absorbs a wavelength also sends it out (Kirchhoff): the share of a black body's light. */
export const WARM_THINGS_SEND = 1 - DARK;
const infrared = (l: number): number => DARK + (1 - DARK) / (1 + Math.exp((l - 2700) / 150));

/** The bands r, g, b, ir, uv at wavelength l (nm). They add up to 1 as far as about 2 µm. */
export function bands(l: number): [number, number, number, number, number] {
  const [a, b, c, d] = [EDGES.uv, EDGES.blue, EDGES.green, EDGES.ir].map((e) => step(l, e));
  // Nested rather than differences of steps, so that no band is ever negative.
  return [a * b * c * (1 - d), a * b * (1 - c), a * (1 - b), a * b * c * d * infrared(l), 1 - a];
}

/** A curve of sunlight.json at wavelength l (nm): the logarithm of W/m²/nm. */
function curve(ys: readonly number[], l: number): number {
  const at = Math.log(l / measured.first) / measured.step;
  // Below 280 nm nothing reaches the ground.
  if (at < 0) return ys[0] / 100 + 5 * at;
  const last = ys.length - 1;
  // Beyond the table, at 4 µm, sunlight goes on as λ⁻⁴ (Rayleigh and Jeans).
  if (at >= last) return ys[last] / 100 - 4 * (at - last) * measured.step;
  const i = Math.floor(at);
  return (ys[i] + (at - i) * (ys[i + 1] - ys[i])) / 100;
}

/** Logarithm of the sun's light on a surface that faces it, at wavelength l (nm). */
export const logSunlight = (l: number): number => curve(measured.direct, l);
/** The same for the light of the whole clear sky. */
export const logSkylight = (l: number): number => curve(measured.sky, l);

/** Temperature (K) of the things in the table; others are looked up at D·T / WARM. */
export const WARM = 295;

/**
 * Logarithm of the light that a surface of temperature WARM gives off at wavelength l (nm), in the
 * same units: WARM_THINGS_SEND of a black body's light.
 */
export function logHeat(l: number): number {
  const metres = l * 1e-9;
  const x = 1.438776877e-2 / (metres * WARM);
  // 2πhc², per nanometre.
  const front = Math.log(3.741771852e-16 * 1e-9) - 5 * Math.log(metres);
  return Math.log(WARM_THINGS_SEND) + front - (x > 30 ? x : Math.log(Math.expm1(x)));
}

type Rgb = [number, number, number];

const toSrgb = ([X, Y, Z]: Rgb): Rgb => [
  3.2406 * X - 1.5372 * Y - 0.4986 * Z,
  -0.9689 * X + 1.8758 * Y + 0.0415 * Z,
  0.0557 * X - 0.204 * Y + 1.057 * Z,
];

export const luminance = (c: ArrayLike<number>): number =>
  0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/** Wavelengths (nm) that the eye sees, evenly in log λ, and what each does to X, Y and Z. */
const VISIBLE = Array.from({ length: 145 }, (_, j) => {
  const l = 380 * Math.exp(j * measured.step);
  return { l, eye: cie(l).map((c) => c * l) as Rgb };
});

/**
 * Linear sRGB of light with the logarithm `light(l)`, sent back by a surface of reflectance `r`
 * and shifted by D, divided by exp(`logScale`): far down the shifts it is too faint for a plain
 * number.
 */
function shifted(
  D: number,
  light: (l: number) => number,
  r: (l: number) => number,
  logScale: number,
): Rgb {
  const xyz: Rgb = [0, 0, 0];
  for (const { l, eye } of VISIBLE) {
    const e = Math.exp(light(D * l) + 5 * Math.log(D) - logScale) * r(D * l);
    for (let i = 0; i < 3; i++) xyz[i] += e * eye[i];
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

const one = (): number => 1;
/** Rayleigh scattering: the blue of the sky overhead, relative to green light. */
const rayleigh = (l: number): number => (550 / Math.max(l, 280)) ** 4;

/** Everything about one shift, before scaling to the picture at rest. */
function raw(D: number): { columns: Rgb[]; logScale: number } {
  const logScale = peak(D);
  const columns = [0, 1, 2, 3, 4].map((i) => shifted(D, logSunlight, (l) => bands(l)[i], logScale));
  // Shifted to the red, warmth is far too faint to be looked up. Sunlight, which ends at 280 nm, is
  // fainter still there, and to divide by it would give infinity.
  const heat: Rgb = D < 1 ? [0, 0, 0] : shifted(D, logHeat, one, logScale);
  columns.push(shifted(D, logSunlight, rayleigh, logScale), heat);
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
const SHADE_AT_REST =
  luminance(shifted(1, logSkylight, one, 0)) / luminance(shifted(1, logSunlight, one, 0));

export interface Shift {
  /** Linear sRGB per unit of r, g, b, ir, uv and sky, and of warmth, divided by `white`. */
  readonly columns: readonly Rgb[];
  /** Logarithm of the luminance of a white surface, 0 at rest. */
  readonly logWhite: number;
}

/** The five bands as light, turned into columns for the colours that are painted. */
function painted(five: readonly Rgb[]): { columns: Rgb[]; white: number } {
  const seen = five.map(balanced);
  // Bands r, g, b as weights that give the painted colour at rest; ir and uv, a little of which
  // is visible, without what they would add there.
  const rgb = [0, 1, 2].map((j) => apply(seen, UNMIX[j]));
  const beyond = [3, 4].map((j) => {
    const added = apply(rgb, REST_COLUMNS[j]);
    return seen[j].map((x, i) => x - added[i]) as Rgb;
  });
  const columns = [...rgb, ...beyond];
  const white = luminance([0, 1, 2].map((i) => columns.reduce((s, c) => s + c[i], 0)));
  return { columns, white };
}

/** The colours of light shifted by D. */
export function shiftOf(D: number): Shift {
  const r = raw(D);
  const { columns, white } = painted(r.columns.slice(0, 5));
  const sky = balanced(r.columns[5]).map((x) => x / SKY_AT_REST) as Rgb;
  const heat = balanced(r.columns[6]);
  return {
    columns: [...columns, sky, heat].map((c) => c.map((x) => x / white) as Rgb),
    logWhite: Math.log(white) + r.logScale - REST.logScale,
  };
}

/**
 * How white looks in the light of the sky alone, shifted by D, against how it looks in sunlight, if
 * both are equally bright at rest: the light in the shade.
 */
export function shadeOf(D: number): Rgb {
  const logScale = peak(D);
  const [sun, sky] = [logSunlight, logSkylight].map((l) => balanced(shifted(D, l, one, logScale)));
  // Colours beyond what a screen can show have negative parts; keep clear of dividing by those.
  const least = 0.1 * Math.max(...sun);
  return sky.map((x, i) =>
    Math.min(8, Math.max(0, x) / Math.max(sun[i], least) / SHADE_AT_REST),
  ) as Rgb;
}

/** Four rows of four numbers: the bands r, g, b, uv, and log white and the band ir beside them. */
const packed = ([r, g, b, ir, uv]: readonly Rgb[], logWhite: number): number[][] => [
  [...r, logWhite],
  [...g, ir[0]],
  [...b, ir[1]],
  [...uv, ir[2]],
];

/**
 * The table for the shader, a picture with SHIFT_STEPS columns and SHIFT_ROWS rows of four numbers.
 * The colours of the bands r, g, b, uv, of the sky and of warmth are the first three of each row;
 * the last ones are log white, the colour of the band ir, nothing, and log white again. Below them
 * is the colour of shade, `shadeOf`. Things without a sky in them need four rows only.
 */
export function shiftRows(): Float32Array<ArrayBuffer> {
  const out = new Float32Array(4 * SHIFT_ROWS * SHIFT_STEPS);
  for (let i = 0; i < SHIFT_STEPS; i++) {
    const { columns, logWhite } = shiftOf(shiftAt(i));
    [
      ...packed(columns, logWhite),
      [...columns[5], 0],
      [...columns[6], logWhite],
      [...shadeOf(shiftAt(i)), 0],
    ].forEach((texel, row) => out.set(texel, 4 * (row * SHIFT_STEPS + i)));
  }
  return out;
}

/**
 * The colours of things that move and get their light shifted by exp(`inward`) from the sun: the
 * same as `shiftOf`, but for step `both` of MOVING_STEPS of the two shifts together. A beam's
 * irradiance per wavelength goes as the cube of its shift.
 */
export function movingShift(both: number, inward: number): Shift {
  const logBoth = Math.log(SHIFT_MIN) + both * STEP_BOTH;
  const logIn = inward * COARSER * STEP_BOTH;
  const [total, out] = [Math.exp(logBoth), Math.exp(logBoth - logIn)];
  const logScale = peak(total);
  const five = [0, 1, 2, 3, 4].map((): Rgb => [0, 0, 0]);
  const [light, reflected] = [sunAt(both), bandsAt(both - COARSER * inward, out)];
  VISIBLE.forEach(({ eye }, j) => {
    const e = Math.exp(light[j] + 5 * logBoth - logScale);
    for (let b = 0; b < 5; b++)
      for (let i = 0; i < 3; i++) five[b][i] += e * reflected[j][b] * eye[i];
  });
  const { columns, white } = painted(five.map(toSrgb));
  return {
    columns: columns.map((c) => c.map((x) => x / white) as Rgb),
    // D⁵·D_in³ is (D·D_in)⁵ / D_in².
    logWhite: Math.log(white) + logScale - REST.logScale - 2 * logIn,
  };
}

/** Remembers what `f` gave for each whole number. */
function kept<A extends unknown[], T>(f: (n: number, ...rest: A) => T) {
  const known = new Map<number, T>();
  return (n: number, ...rest: A): T => {
    let x = known.get(n);
    if (x === undefined) known.set(n, (x = f(n, ...rest)));
    return x;
  };
}
const sunAt = kept((both) => {
  const D = SHIFT_MIN * Math.exp(both * STEP_BOTH);
  return VISIBLE.map(({ l }) => logSunlight(D * l));
});
const bandsAt = kept((_, D: number) => VISIBLE.map(({ l }) => bands(D * l)));

/**
 * The table for moving things: columns for the two shifts together, and MOVING_ROWS blocks of
 * MOVING_IN_STEPS rows each, one row per shift on the way in.
 */
export function movingRows(): Float32Array<ArrayBuffer> {
  const out = new Float32Array(4 * MOVING_STEPS * MOVING_ROWS * MOVING_IN_STEPS);
  for (let q = 0; q < MOVING_IN_STEPS; q++)
    for (let i = 0; i < MOVING_STEPS; i++) {
      const { columns, logWhite } = movingShift(i, q - IN_EACH_WAY);
      packed(columns, logWhite).forEach((texel, row) =>
        out.set(texel, 4 * ((row * MOVING_IN_STEPS + q) * MOVING_STEPS + i)),
      );
    }
  return out;
}

export const shiftAt = (i: number): number =>
  SHIFT_MIN * (SHIFT_MAX / SHIFT_MIN) ** (i / (SHIFT_STEPS - 1));

/** How a material looks beyond the visible. */
export interface Bands {
  /** Brightness in the near infrared (about 0.7–1.5 µm), as a multiple of its visible luminance. */
  readonly infrared: number;
  /** The same in the ultraviolet (300–400 nm). */
  readonly ultraviolet: number;
  /** Temperature (K) on a sunny day. */
  readonly kelvin: number;
  /** The ground, which stands still even where a moving thing darkens it. */
  readonly ground?: boolean;
}

const looks = (infrared: number, ultraviolet: number, kelvin: number): Bands => ({
  infrared,
  ultraviolet,
  kelvin,
});

/**
 * Typical values, rounded: leaves are dark to the eye but reflect about half the infrared (the
 * "red edge"); textile dyes hardly absorb it; the titanium dioxide in white paint swallows the
 * ultraviolet. The sun warms dark things more; leaves keep cool by evaporating water.
 */
export const MATERIAL_BANDS = {
  neutral: looks(1, 1, 300),
  leaves: looks(6, 0.5, 297),
  bark: looks(2, 0.5, 299),
  brick: looks(1.8, 0.4, 301),
  paint: looks(0.95, 0.12, 300),
  mineral: looks(1.2, 0.7, 301),
  asphalt: looks(1.4, 0.8, 310),
  glass: looks(0.8, 0.8, 297),
  cloth: looks(2.5, 0.5, 301),
  lamp: looks(0, 0, 300),
} as const satisfies Record<string, Bands>;
