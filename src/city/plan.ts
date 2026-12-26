import { seeded } from "../math/random";
import type { V3 } from "../relativity/worldline";
import { CORNERS, LOT, ROWS } from "./building";
import { BLOCK, KERB, type BlockKind, PITCH } from "./street";

/**
 * The plan of a city without end: what stands on block (i, j) follows from i and j alone, so
 * nothing is stored and you find the same block again when you come back.
 *
 * City coordinates: x to the east, y up, z to the south, in metres; block (0, 0) is centred
 * on the origin and the streets run half-way between the blocks.
 */

/** Something that stands still: a place on the ground, a heading and a look. */
export interface Placed {
  readonly at: readonly [number, number];
  /** Quarter turns (or a fraction) about the vertical; 0 faces +z. */
  readonly turn: number;
  readonly tint: V3;
  readonly scale?: number;
}

export interface Block {
  readonly kind: BlockKind;
  readonly centre: readonly [number, number];
  /** Buildings by style: rows first, then corners (see building.ts). */
  readonly buildings: readonly (Placed & { readonly style: number })[];
  readonly tower?: Placed;
  readonly fountain?: Placed;
  readonly trees: readonly (Placed & { readonly variant: number })[];
  readonly lamps: readonly Placed[];
  readonly benches: readonly Placed[];
  readonly bins: readonly Placed[];
  readonly parked: readonly (Placed & { readonly style: number })[];
}

const PLASTER: readonly V3[] = [
  [1, 0.97, 0.9],
  [0.98, 0.86, 0.62],
  [0.93, 0.72, 0.58],
  [0.8, 0.87, 0.9],
  [0.78, 0.86, 0.74],
  [0.95, 0.9, 0.84],
];
export const PAINTS: readonly V3[] = [
  [0.93, 0.94, 0.95],
  [0.12, 0.13, 0.15],
  [0.62, 0.65, 0.68],
  [0.7, 0.1, 0.08],
  [0.1, 0.24, 0.52],
  [0.16, 0.36, 0.26],
  [0.92, 0.66, 0.1],
  [0.4, 0.42, 0.46],
];
/** The first kinds of tree are broad-leaved; the spruces, last, only grow in parks. */
const STREET_TREES = 6;
const WHITE: V3 = [1, 1, 1];

const pick = <T>(xs: readonly T[], r: number): T =>
  xs[Math.min(xs.length - 1, Math.floor(r * xs.length))];

/** A seed for block (i, j) that does not repeat in rows (primes of Teschner et al. 2003). */
const seedOf = (i: number, j: number): number =>
  (Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ 0x5bd1e995) >>> 0;

export function kindOf(i: number, j: number): BlockKind {
  // You start beside block (0, 0): keep the first view a street of houses, with a park ahead.
  if (i === 1 && j === -1) return "park";
  if (Math.abs(i) <= 1 && Math.abs(j) <= 1) return "houses";
  const r = seeded(seedOf(i, j))();
  return r < 0.14 ? "park" : r < 0.27 ? "tower" : "houses";
}

/** The point (x, z) turned by k quarter turns about the vertical, as the frames are. */
export function turned([x, z]: readonly [number, number], k: number): [number, number] {
  const a = (Math.PI / 2) * k;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return [c * x + s * z, -s * x + c * z];
}

export function planBlock(i: number, j: number, treeKinds: number): Block {
  const rnd = seeded(seedOf(i, j));
  rnd();
  const kind = kindOf(i, j);
  const centre = [i * PITCH, j * PITCH] as const;
  const place = (p: readonly [number, number], turn: number, tint: V3 = WHITE): Placed => ({
    at: [centre[0] + p[0], centre[1] + p[1]],
    turn,
    tint,
  });
  const treeTint = (): V3 => {
    const [light, warm] = [0.9 + 0.2 * rnd(), rnd() - 0.5];
    return [light * (1 + 0.2 * warm), light, light * (1 - 0.15 * warm)];
  };
  const tree = (p: readonly [number, number], scale: number, kinds = treeKinds) => ({
    ...place(p, 4 * rnd(), treeTint()),
    variant: Math.floor(rnd() * kinds),
    scale: scale * (0.85 + 0.3 * rnd()),
  });
  const buildings: (Placed & { style: number })[] = [];
  const trees: (Placed & { variant: number })[] = [];
  const lamps: Placed[] = [];
  const benches: Placed[] = [];
  const bins: Placed[] = [];
  const parked: (Placed & { style: number })[] = [];
  for (let k = 0; k < 4; k++) {
    const around = (x: number, z: number): [number, number] => turned([x, z], k);
    if (kind === "houses") {
      buildings.push(
        {
          ...place(around(0, LOT), k, pick(PLASTER, rnd())),
          style: Math.floor(rnd() * ROWS.length),
        },
        {
          ...place(around(LOT, LOT), k, pick(PLASTER, rnd())),
          style: ROWS.length + Math.floor(rnd() * CORNERS.length),
        },
      );
    }
    // Trees and lamps take turns along the kerb.
    for (const x of [-15, -5, 5, 15])
      if (rnd() < 0.8) trees.push(tree(around(x, KERB - 0.9), 0.85, STREET_TREES));
    for (const x of [-10, 10]) lamps.push(place(around(x, KERB - 0.55), k));
    bins.push(place(around(-10.8, KERB - 0.6), k));
    benches.push(place(around(rnd() < 0.5 ? 0 : 12.3, KERB - 1), k + 2));
    // Cars park with the traffic, on the right: along this side it runs towards +x.
    for (let x = -16.5; x < 17; x += 5.5)
      if (rnd() < 0.6)
        parked.push({
          ...place(around(x + 0.5 * (rnd() - 0.5), PITCH / 2 - 5.1), k - 1, pick(PAINTS, rnd())),
          style: rnd() < 0.15 ? 2 : rnd() < 0.5 ? 0 : 1,
        });
    if (kind === "park") {
      for (let n = 0; n < 9; n++) {
        const [x, z] = [3 + 18 * rnd(), 3 + 18 * rnd()];
        if (Math.abs(Math.hypot(x, z) - 12) > 2.2 && Math.hypot(x, z) > 6.5)
          trees.push(tree(around(x, z), 1.15));
      }
      benches.push(place(around(2.2, 9.6), k), place(around(-2.2, 15), k + 2));
      lamps.push(place(around(9.9, 9.9), k + 0.5));
    }
    if (kind === "tower") {
      for (const x of [-18, -9, 9, 18]) trees.push(tree(around(x, 19), 0.9));
      benches.push(place(around(-13.5, 18.6), k), place(around(13.5, 18.6), k));
    }
  }
  if (kind === "houses") trees.push(tree([1, -1], 1.1), tree([-2.5, 2.5], 0.8));
  return {
    kind,
    centre,
    buildings,
    tower: kind === "tower" ? place([0, 0], 0) : undefined,
    fountain: kind === "park" ? place([0, 0], 0) : undefined,
    trees,
    lamps,
    benches,
    bins,
    parked,
  };
}

/** Half the side of what one cannot walk through on a block (m): 0 for a park. */
export function solidHalf(kind: BlockKind): number {
  return kind === "houses" ? BLOCK : kind === "tower" ? 13.5 : 3;
}

/** Height of what stands on a block (m), for flying over it. */
export const solidHeight = (kind: BlockKind): number =>
  kind === "houses" ? 34 : kind === "tower" ? 88 : 8;
