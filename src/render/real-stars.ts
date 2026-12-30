import { blackbodyRgb } from "../bh/blackbody";

/**
 * The stars of the Hipparcos catalogue, for src/render/wgsl/real-stars.wgsl. The file is made by
 * scripts/stars/build_stars.py; its terms are in public/stars/LICENSE.md.
 */
const FILE = `${import.meta.env.BASE_URL}stars/hipparcos.bin`;
const BYTES = 6;

export interface CatalogueStar {
  /** Right ascension and declination (rad, J2000). */
  readonly ra: number;
  readonly dec: number;
  /** Visual magnitude: 5 more is 100 times fainter. */
  readonly mag: number;
  /** Surface temperature (K), from the colour. */
  readonly temperature: number;
}

/**
 * Temperature (K) of a star with the colour index B−V, taken as a black body (Ballesteros 2012, eq. 14).
 */
export function starTemperature(bv: number): number {
  return 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62));
}

export function readStars(file: ArrayBuffer): CatalogueStar[] {
  const view = new DataView(file);
  return Array.from({ length: Math.floor(file.byteLength / BYTES) }, (_, i) => ({
    ra: (view.getUint16(i * BYTES, true) / 65536) * 2 * Math.PI,
    dec: (view.getInt16(i * BYTES + 2, true) / 32767) * (Math.PI / 2),
    mag: view.getUint8(i * BYTES + 4) / 16 - 2,
    temperature: starTemperature(view.getUint8(i * BYTES + 5) / 64 - 0.5),
  }));
}

/**
 * Which right ascension lies along the world's +x axis (rad). The celestial north pole is +z. A free
 * choice, made so that the black hole's start looks towards Orion.
 */
export const SKY_TURN = (84 * Math.PI) / 180;

/** Direction of a star in the world: seen from inside, the sky is the right way round. */
export function starDirection({ ra, dec }: Pick<CatalogueStar, "ra" | "dec">): number[] {
  const a = ra - SKY_TURN;
  return [Math.cos(dec) * Math.cos(a), Math.cos(dec) * Math.sin(a), Math.sin(dec)];
}

/** Light of a star of magnitude 0, spread over the sky (sr): bright enough that magnitude 6.5 just shows. */
const LIGHT = 6e-6;

/**
 * Bright stars are few, so a pixel can look for them in a wide circle; the many faint ones need small cells. Hence
 * three grids. Each holds the stars fainter than the one before, down to `faintest`, on n × n cells per
 * face of a cube. The shader's STAR_GRIDS has the same n.
 */
const GRIDS = [
  { n: 8, faintest: 5 },
  { n: 32, faintest: 7.5 },
  { n: 128, faintest: Infinity },
] as const;

/** The cube's faces +x, −x, +y, −y, +z, −z: the axis each looks along, and the two across it. */
const FACES = [0, 1, 2].flatMap((axis) => {
  const [u, v] = [0, 1, 2].filter((i) => i !== axis);
  return [1, -1].map((sign) => ({ axis, sign, u, v }));
});

/** So many cells of its neighbours does a face repeat on each side: as far as a pixel searches. */
const RIM = 3;
/** Steps per face of the map of haze, and how far a star's light is spread on it (rad). */
const HAZE = { n: 16, wide: 0.07 } as const;

/** Tangent of the angle from a face's centre at `at`, which runs evenly over the face from 0 to 1. */
const tangent = (at: number): number => Math.tan((at - 0.5) * (Math.PI / 2));

/** Which grid holds a star of this magnitude. */
const gridOf = (mag: number): number => GRIDS.findIndex(({ faintest }) => mag <= faintest);

/**
 * The mean light of each grid's stars per sr, for pixels in which they merge: two rows per point, lights and
 * mean temperatures. The points lie on the cells' corners, so faces agree where they meet.
 */
function hazeMap(
  stars: readonly CatalogueStar[],
  directions: readonly number[][],
  light: readonly number[],
): number[] {
  // Nearby stars together first: light, direction and temperature, each times the light.
  const clumps = GRIDS.map(() => new Map<number, number[]>());
  stars.forEach(({ mag, temperature }, i) => {
    const d = directions[i];
    const key = d.reduce((sum, c) => 50 * sum + Math.floor((c + 1) * 12), 0);
    const clump = clumps[gridOf(mag)];
    const sum = clump.get(key) ?? [0, 0, 0, 0, 0];
    [1, ...d, temperature].forEach((v, j) => (sum[j] += light[i] * v));
    clump.set(key, sum);
  });
  const rows: number[] = [];
  const sharp = 1 / HAZE.wide ** 2;
  for (const { axis, sign, u, v } of FACES)
    for (let y = 0; y <= HAZE.n; y++)
      for (let x = 0; x <= HAZE.n; x++) {
        const d = [0, 0, 0];
        [d[axis], d[u], d[v]] = [sign, tangent(x / HAZE.n), tangent(y / HAZE.n)];
        const l = Math.hypot(...d);
        const means = clumps.map((clump) => {
          let [sum, heat] = [0, 0];
          for (const [w, a, b, c, h] of clump.values()) {
            const share = Math.exp(
              sharp * ((a * d[0] + b * d[1] + c * d[2]) / (l * Math.hypot(a, b, c)) - 1),
            );
            sum += w * share;
            heat += h * share;
          }
          return [(sum * sharp) / (2 * Math.PI), sum > 1e-30 ? heat / sum : 6500];
        });
        rows.push(...means.map((m) => m[0]), 0, ...means.map((m) => m[1]), 0);
      }
  return rows;
}

/**
 * The table `star_table` of the shader: the map of haze, then a row per cell, then two rows per star.
 *
 * A cell: its first star's row, and the row after its last star's. A star: direction and light;
 * temperature and 1 / luminance of a black body at it.
 *
 * Every face has a rim of cells round it that repeat the stars of its neighbours, so that a pixel at the edge
 * finds what lies beyond without a second face.
 */
export function starTable(stars: readonly CatalogueStar[]): Float32Array<ArrayBuffer> {
  const directions = stars.map(starDirection);
  const light = stars.map(({ mag }) => LIGHT * 10 ** (-0.4 * mag));
  const haze = hazeMap(stars, directions, light);

  const starts: number[] = [];
  let cellCount = 0;
  for (const { n } of GRIDS) {
    starts.push(cellCount);
    cellCount += 6 * (n + 2 * RIM) ** 2;
  }
  // Every star with the cells that it is in, as pairs.
  const pairs: number[] = [];
  const counts = new Uint32Array(cellCount);
  stars.forEach(({ mag }, i) => {
    const grid = gridOf(mag);
    const { n } = GRIDS[grid];
    const wide = n + 2 * RIM;
    const d = directions[i];
    const place = (c: number, w: number): number =>
      Math.floor(((Math.atan(c / w) * 2) / Math.PI + 0.5) * n) + RIM;
    FACES.forEach(({ axis, sign, u, v }, f) => {
      const w = d[axis] * sign;
      if (w <= 0) return;
      const x = place(d[u], w);
      const y = place(d[v], w);
      if (Math.min(x, y) < 0 || Math.max(x, y) >= wide) return;
      const cell = starts[grid] + (f * wide + y) * wide + x;
      pairs.push(cell, i);
      counts[cell]++;
    });
  });

  // Many stars share one of the 256 colours in the file.
  const perLuminance = new Map<number, number>();
  for (const t of new Set(stars.map((s) => s.temperature))) {
    const [r, g, b] = blackbodyRgb(t).map((c) => Math.max(0, c));
    perLuminance.set(t, 1 / (0.2126 * r + 0.7152 * g + 0.0722 * b));
  }
  const cellRow = haze.length / 4;
  let row = cellRow + cellCount;
  const table = new Float32Array(4 * (row + pairs.length));
  table.set(haze);
  counts.forEach((count, cell) => {
    table.set([row, row + 2 * count], 4 * (cellRow + cell));
    row += 2 * count;
  });
  const next = Uint32Array.from(counts, (_, cell) => table[4 * (cellRow + cell)]);
  for (let p = 0; p < pairs.length; p += 2) {
    const [cell, i] = [pairs[p], pairs[p + 1]];
    const t = stars[i].temperature;
    table.set([...directions[i], light[i], t, perLuminance.get(t)!], 4 * next[cell]);
    next[cell] += 2;
  }
  return table;
}

async function load(): Promise<Float32Array<ArrayBuffer>> {
  const response = await fetch(FILE);
  if (!response.ok) throw new Error(`${FILE}: HTTP ${response.status}`);
  return starTable(readStars(await response.arrayBuffer()));
}

/** Kept, since making it takes about half a second. */
let table: Promise<Float32Array<ArrayBuffer>> | undefined;

/** Fetches the catalogue. Without it the sky stays empty, and the world still runs. */
export async function loadStarTable(): Promise<Float32Array<ArrayBuffer>> {
  try {
    return await (table ??= load());
  } catch (e) {
    console.error("Could not load the stars", e);
    table = undefined;
    return starTable([]);
  }
}
