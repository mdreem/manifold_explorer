import { seeded } from "../math/random";

/**
 * A random potential Φ, and space with it:
 *
 *   ds² = −e^(2Φ) dt² + e^(−2Φ) (dx² + dy² + dz²)   (c = 1)
 *
 * For small Φ this is the metric of matter that hardly moves, with Newton's potential Φ. The noise is a
 * Gaussian random field: a sum of plane waves with random heights and phases. It fills a ball. Outside space is flat.
 */

export type Vec3 = [number, number, number];

/** Radius of the ball. It sets the scale of all lengths. */
export const BALL = 10;
/** Within this share of the radius (squared) the noise has its full strength. Further out it fades. */
const FULL = 0.5;

/** Points along each side of the tile, as many as the graphics card gets. */
export const TILE = 64;
/** The waves in it: so many of them fit into the tile at least and at most. */
const [LEAST, MOST] = [3, 5.5];
/** The tile's side in units of the size of a lump, which is half a typical wavelength. */
export const LUMPS = 9;

/** The coarse lumps, and the same tile once more for the fine ones: so much smaller, turned and shifted. */
export const LEVELS = 2;
export const FINER = 3.5;

/** What the noise is like. */
export interface Noise {
  /** Φ of the coarse lumps, as root mean square. */
  readonly strength: number;
  /** Size of a coarse lump. */
  readonly size: number;
  /** Φ of the fine lumps against that of the coarse ones. */
  readonly fine: number;
  /** Which part of the endless pattern fills the ball. */
  readonly pattern: number;
}

/** A turn, as three rows. */
type Turn = readonly [Vec3, Vec3, Vec3];

/** Two turns with nothing in common with the axes or each other, so that nobody sees the tile repeat. */
export const TURNS: readonly Turn[] = [
  [0.36, 0.48, 0.8, 1],
  [-0.62, 0.3, 0.55, 0.7],
].map(turnOf);

/** The turn of a quaternion of any length. */
function turnOf([x, y, z, w]: readonly number[]): Turn {
  const s = 2 / (x * x + y * y + z * z + w * w);
  return [
    [1 - s * (y * y + z * z), s * (x * y - z * w), s * (x * z + y * w)],
    [s * (x * y + z * w), 1 - s * (x * x + z * z), s * (y * z - x * w)],
    [s * (x * z - y * w), s * (y * z + x * w), 1 - s * (x * x + y * y)],
  ];
}

/** A plane wave c cos(2π m·u) − s sin(2π m·u) over the tile, 0 ≤ u < 1. */
interface Wave {
  readonly m: Vec3;
  readonly c: number;
  readonly s: number;
}

/** The waves of the tile: every one that fits, one of each ± pair. Their sum has mean square 1. */
export function waves(): readonly Wave[] {
  const next = seeded(20261229);
  const all: Wave[] = [];
  const n = Math.floor(MOST);
  for (let z = 0; z <= n; z++)
    for (let y = -n; y <= n; y++)
      for (let x = -n; x <= n; x++) {
        const size = Math.hypot(x, y, z);
        const half = z > 0 || (z === 0 && (y > 0 || (y === 0 && x > 0)));
        if (!half || size < LEAST || size > MOST) continue;
        // Box and Muller: two numbers with a normal distribution.
        const r = Math.sqrt(-2 * Math.log(1 - next()));
        const angle = 2 * Math.PI * next();
        all.push({ m: [x, y, z], c: r * Math.cos(angle), s: r * Math.sin(angle) });
      }
  const scale = Math.sqrt(2 / all.reduce((sum, w) => sum + w.c ** 2 + w.s ** 2, 0));
  return all.map((w) => ({ m: w.m, c: w.c * scale, s: w.s * scale }));
}

/** Slope and value of the noise at u in the tile, summed wave by wave: slow, to check the tile by. */
export function exactly(all: readonly Wave[], u: Vec3): [number, number, number, number] {
  const out: [number, number, number, number] = [0, 0, 0, 0];
  for (const { m, c, s } of all) {
    const a = 2 * Math.PI * (m[0] * u[0] + m[1] * u[1] + m[2] * u[2]);
    const [cos, sin] = [Math.cos(a), Math.sin(a)];
    const slope = -2 * Math.PI * (c * sin + s * cos);
    for (let i = 0; i < 3; i++) out[i] += slope * m[i];
    out[3] += c * cos - s * sin;
  }
  return out;
}

let made: Float32Array<ArrayBuffer> | undefined;

/**
 * The tile: slope (x, y, z) and value of the noise at TILE³ points, x fastest. Made once. Summing over one axis at
 * a time (as in a Fourier transform) takes 11 terms per point where all waves together would take 290.
 */
export function tile(): Float32Array<ArrayBuffer> {
  if (made) return made;
  const n = Math.floor(MOST);
  const wide = 2 * n + 1;
  const [cos, sin] = [Math.cos, Math.sin].map((f) =>
    Float64Array.from({ length: TILE }, (_, i) => f((2 * Math.PI * i) / TILE)),
  );
  const turn = (m: number, i: number) => (((m * i) % TILE) + TILE) % TILE;
  // Sums over z, for each pair of waves along x and y.
  const overZ = new Float64Array(wide * wide * TILE * 4);
  // The same times 2π m_z, for the slope along z, is kept beside it.
  for (const { m, c, s } of waves())
    for (let z = 0; z < TILE; z++) {
      const a = turn(m[2], z);
      const re = c * cos[a] - s * sin[a];
      const im = c * sin[a] + s * cos[a];
      const at = 4 * (((m[1] + n) * wide + m[0] + n) * TILE + z);
      overZ[at] += re;
      overZ[at + 1] += im;
      overZ[at + 2] += 2 * Math.PI * m[2] * re;
      overZ[at + 3] += 2 * Math.PI * m[2] * im;
    }
  const out = new Float32Array(TILE ** 3 * 4);
  // Sums over y for one row of points: value, times 2π m_y, times 2π m_z.
  const row = new Float64Array(wide * 6);
  for (let z = 0; z < TILE; z++)
    for (let y = 0; y < TILE; y++) {
      row.fill(0);
      for (let my = -n; my <= n; my++) {
        const a = turn(my, y);
        const ky = 2 * Math.PI * my;
        for (let mx = 0; mx < wide; mx++) {
          const at = 4 * (((my + n) * wide + mx) * TILE + z);
          const re = overZ[at] * cos[a] - overZ[at + 1] * sin[a];
          const im = overZ[at] * sin[a] + overZ[at + 1] * cos[a];
          row[6 * mx] += re;
          row[6 * mx + 1] += im;
          row[6 * mx + 2] += ky * re;
          row[6 * mx + 3] += ky * im;
          row[6 * mx + 4] += overZ[at + 2] * cos[a] - overZ[at + 3] * sin[a];
          row[6 * mx + 5] += overZ[at + 2] * sin[a] + overZ[at + 3] * cos[a];
        }
      }
      for (let x = 0; x < TILE; x++) {
        const to = 4 * ((z * TILE + y) * TILE + x);
        for (let i = 0; i < wide; i++) {
          const a = turn(i - n, x);
          const [re, im] = [row[6 * i], row[6 * i + 1]];
          const sine = re * sin[a] + im * cos[a];
          out[to] -= 2 * Math.PI * (i - n) * sine;
          out[to + 1] -= row[6 * i + 2] * sin[a] + row[6 * i + 3] * cos[a];
          out[to + 2] -= row[6 * i + 4] * sin[a] + row[6 * i + 5] * cos[a];
          out[to + 3] += re * cos[a] - im * sin[a];
        }
      }
    }
  return (made = out);
}

/** The tile between its points, as the graphics card reads it: linear along each axis, and round at the ends. */
export function look(u: Vec3): [number, number, number, number] {
  const data = tile();
  const p = u.map((x) => (x - Math.floor(x)) * TILE);
  const i = p.map(Math.floor);
  const f = p.map((x, c) => x - i[c]);
  const out: [number, number, number, number] = [0, 0, 0, 0];
  for (let corner = 0; corner < 8; corner++) {
    let weight = 1;
    let at = 0;
    for (let c = 2; c >= 0; c--) {
      const far = (corner >> c) & 1;
      weight *= far ? f[c] : 1 - f[c];
      at = at * TILE + ((i[c] + far) % TILE);
    }
    for (let c = 0; c < 4; c++) out[c] += weight * data[4 * at + c];
  }
  return out;
}

/** One level of the noise: a place x is at `scale` · turned x + shift in the tile. */
export interface Level {
  readonly turn: Turn;
  readonly scale: number;
  readonly shift: Vec3;
  readonly strength: number;
}

/** The levels of a noise, the coarsest first. Those without strength are left out. */
export function levels({ strength, size, fine, pattern }: Noise): readonly Level[] {
  const next = seeded(pattern);
  return TURNS.map((turn, i): Level => {
    const shift: Vec3 = [next(), next(), next()];
    return { turn, shift, scale: FINER ** i / (LUMPS * size), strength: strength * fine ** i };
  }).filter((l) => l.strength > 0);
}

export interface Potential {
  readonly value: number;
  readonly slope: Vec3;
}

/** The share of its strength that the noise has at a distance from the middle, given squared, and its slope over that. */
export function fade(r2: number): [number, number] {
  const q = Math.min(Math.max((1 - r2 / (BALL * BALL)) / FULL, 0), 1);
  return [q * q * (3 - 2 * q), (-6 * q * (1 - q)) / (FULL * BALL * BALL)];
}

/** Φ and its slope. `at` in the tile is read by `read`. */
export function potential(all: readonly Level[], x: Vec3, read = look): Potential {
  const [share, change] = fade(x[0] ** 2 + x[1] ** 2 + x[2] ** 2);
  if (share === 0) return { value: 0, slope: [0, 0, 0] };
  let value = 0;
  const slope: Vec3 = [0, 0, 0];
  for (const { turn, scale, shift, strength } of all) {
    const [gx, gy, gz, v] = read(
      turn.map((r, i) => scale * (r[0] * x[0] + r[1] * x[1] + r[2] * x[2]) + shift[i]) as Vec3,
    );
    value += strength * v;
    for (let i = 0; i < 3; i++)
      slope[i] += strength * scale * (turn[0][i] * gx + turn[1][i] * gy + turn[2][i] * gz);
  }
  return {
    value: share * value,
    slope: slope.map((s, i) => share * s + 2 * x[i] * change * value) as Vec3,
  };
}
