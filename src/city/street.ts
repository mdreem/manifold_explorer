import type { P3, TexturedMeshData } from "../render/curved/textured-mesh";
import { Draft } from "./draft";
import { LOT } from "./building";

/**
 * The ground of one block with half of the street on each side: a square tile, centred on the
 * block, so that tiles side by side make the city.
 */

/** From one block to the next (m). */
export const PITCH = 64;
/** Half the side of the built part, and of the kerb round it. */
export const BLOCK = 1.5 * LOT;
export const KERB = BLOCK + 3.25;
const HALF = PITCH / 2;
const CORNER = 4;
export const KERB_HEIGHT = 0.14;

/** Middle of a driving lane and of a row of parked cars, measured from the middle of the street. */
export const LANE = 2;
export const PARKED = 5.1;

type P2 = readonly [number, number];

/** Points along the kerb, with the points level with them on the built part and mid-street. */
function outline(cell: number): { inner: P2; kerb: P2; middle: P2 }[] {
  const straight = KERB - CORNER;
  const n = Math.ceil((2 * straight) / cell);
  const arc = Math.max(3, Math.ceil((Math.PI * CORNER) / 2 / cell) * 2);
  const clamp = (x: number): number => Math.max(-BLOCK, Math.min(BLOCK, x));
  const points: { inner: P2; kerb: P2; middle: P2 }[] = [];
  for (let k = 0; k < 4; k++) {
    // Turned by k quarter turns.
    const turn = ([x, z]: P2): P2 =>
      k === 0 ? [x, z] : k === 1 ? [z, -x] : k === 2 ? [-x, -z] : [-z, x];
    const put = (kerb: P2, middle: P2): void => {
      points.push({
        inner: turn([clamp(kerb[0]), clamp(kerb[1])]),
        kerb: turn(kerb),
        middle: turn(middle),
      });
    };
    for (let i = 0; i < n; i++) {
      const x = -straight + (2 * straight * i) / n;
      put([x, KERB], [x, HALF]);
    }
    for (let i = 0; i < arc; i++) {
      const a = (Math.PI / 2) * (i / arc);
      const [s, c] = [Math.sin(a), Math.cos(a)];
      const t = (HALF - straight) / Math.max(s, c);
      put([straight + CORNER * s, straight + CORNER * c], [straight + t * s, straight + t * c]);
    }
  }
  return points;
}

const flat = ([x, z]: P2, y: number): P3 => [x, y, z];
/** Pictures lie on the ground by place, so that they run on from tile to tile. */
function ground(
  d: Draft,
  a: P2,
  b: P2,
  c: P2,
  e: P2,
  y: number,
  name: "asphalt" | "paving" | "lawn",
  shade: (p: P3) => number = () => 1,
): void {
  const size = name === "asphalt" ? 4 : 2;
  // One quad per cell already: corners get their own place in the picture.
  const s = { layer: d.layer(name), tint: 0 };
  const [i, j, k, l] = [a, b, c, e].map((p) => {
    const at = flat(p, y);
    return d.b.vertex(at, [0, 1, 0], p[0] / size, p[1] / size, { ...s, shade: shade(at) });
  });
  d.b.triangle(i, j, k);
  d.b.triangle(i, k, l);
}

const mix2 = (a: P2, b: P2, t: number): P2 => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];

export type BlockKind = "houses" | "park" | "tower";

/** The tile for a kind of block, in levels of detail. */
export function tileMeshes(kind: BlockKind): TexturedMeshData[] {
  return [0.8, 2.4, 7].map((cell) => {
    const d = new Draft(cell, cell < 1);
    const line = outline(cell);
    const strip = (
      from: "inner" | "kerb",
      to: "kerb" | "middle",
      width: number,
      y: number,
      name: "asphalt" | "paving",
      shade: (p: P3) => number,
    ): void => {
      const rows = Math.max(1, Math.ceil(width / cell));
      line.forEach((p, i) => {
        const q = line[(i + 1) % line.length];
        for (let r = 0; r < rows; r++) {
          const at = (o: typeof p, t: number): P2 => mix2(o[from], o[to], t / rows);
          ground(d, at(p, r), at(p, r + 1), at(q, r + 1), at(q, r), y, name, shade);
        }
      });
    };
    const reach = (p: P3): number => Math.max(Math.abs(p[0]), Math.abs(p[2]));
    // Darker along the walls and in the gutter.
    strip("inner", "kerb", KERB - BLOCK, KERB_HEIGHT, "paving", (p) =>
      kind === "houses" ? 1 - 0.3 * Math.exp((BLOCK - reach(p)) / 0.7) : 1,
    );
    strip(
      "kerb",
      "middle",
      HALF - KERB,
      0,
      "asphalt",
      (p) => 1 - 0.18 * Math.exp((KERB - reach(p)) / 0.4),
    );
    line.forEach((p, i) => {
      const q = line[(i + 1) % line.length];
      d.quad(
        flat(p.kerb, 0),
        flat(q.kerb, 0),
        flat(q.kerb, KERB_HEIGHT),
        flat(p.kerb, KERB_HEIGHT),
        "ashlar",
        { shade: 0.85 },
      );
    });
    const n = Math.ceil((2 * BLOCK) / cell);
    const at = (i: number): number => -BLOCK + (2 * BLOCK * i) / n;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const [x, z] = [(at(i) + at(i + 1)) / 2, (at(j) + at(j + 1)) / 2];
        // A park has a round path and two straight ones.
        const r = Math.hypot(x, z);
        const path = Math.abs(r - 12) < 1.3 || Math.min(Math.abs(x), Math.abs(z)) < 1.3 || r < 4.5;
        const name =
          kind === "park"
            ? path
              ? "paving"
              : "lawn"
            : kind === "tower"
              ? "paving"
              : Math.max(Math.abs(x), Math.abs(z)) < 5
                ? "lawn"
                : "paving";
        ground(
          d,
          [at(i), at(j)],
          [at(i), at(j + 1)],
          [at(i + 1), at(j + 1)],
          [at(i + 1), at(j)],
          KERB_HEIGHT,
          name,
        );
      }
    return d.build();
  });
}

/** White lines on one tile's half of the streets: drawn a little nearer than the road. */
export function markingMeshes(): TexturedMeshData[] {
  return [0.8, 2.4].map((cell) => {
    const d = new Draft(cell, false);
    /** A painted rectangle between two corners, for the street along z and the one along x. */
    const paint = (x0: number, z0: number, x1: number, z1: number): void => {
      for (const [a, b, c, e] of [
        [x0, z0, x1, z1],
        [z0, x0, z1, x1],
      ]) {
        const [left, right] = [Math.min(a, c), Math.max(a, c)];
        const [far, near] = [Math.min(b, e), Math.max(b, e)];
        d.rect([left, 0.012, near], [right - left, 0, 0], [0, 0, far - near], "enamel", {
          shade: 0.86,
        });
      }
    };
    for (const s of [-1, 1]) {
      // Half the width of the broken line in the middle; the next tile has the other half.
      for (let z = -20; z < 20; z += 5) paint(s * HALF, z, s * (HALF - 0.07), z + 2.6);
      for (const end of [-1, 1]) {
        const from = end * (KERB - CORNER + 0.4);
        // Zebra stripes, and a line where cars wait: they keep to the right.
        for (let x = HALF - 0.45; x > KERB + 0.3; x -= 1.1)
          paint(s * x, from, s * (x - 0.55), from + end * 3);
        if (s === end)
          paint(s * (HALF - 0.2), from - end * 1.1, s * (HALF - 3.6), from - end * 0.75);
      }
    }
    return d.build();
  });
}
