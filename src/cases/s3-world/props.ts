import type { Space } from "../../math/space";
import { type MeshData, fromEuclidean, fromEuclideanIn } from "../../render/curved/mesh-data";

/** Flat-shaded Euclidean triangles (metres) mapped into a space of radius R (S³ by default). */
function flat(tris: number[][][], R: number, space?: Space): MeshData {
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  for (const [a, b, c] of tris) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    for (const v of [a, b, c]) {
      pos.push(v[0] / R, v[1] / R, v[2] / R);
      nor.push(n[0] / l, n[1] / l, n[2] / l);
      idx.push(idx.length);
    }
  }
  return space ? fromEuclideanIn(space, pos, nor, idx) : fromEuclidean(pos, nor, idx);
}

/** Cone (or frustum with top radius r1) standing on y = y0. */
function frustum(r0: number, r1: number, y0: number, y1: number, sides: number): number[][][] {
  const tris: number[][][] = [];
  for (let i = 0; i < sides; i++) {
    const a0 = (2 * Math.PI * i) / sides;
    const a1 = (2 * Math.PI * (i + 1)) / sides;
    const p = (r: number, a: number, y: number): number[] => [r * Math.cos(a), y, r * Math.sin(a)];
    tris.push([p(r0, a0, y0), p(r1, a0, y1), p(r0, a1, y0)]);
    if (r1 > 0) tris.push([p(r0, a1, y0), p(r1, a0, y1), p(r1, a1, y1)]);
    tris.push([p(r0, a1, y0), [0, y0, 0], p(r0, a0, y0)]);
  }
  return tris;
}

/** A tree of height `height` metres: trunk and two stacked cones. */
export function treeTrunk(height: number, R: number, space?: Space): MeshData {
  return flat(frustum((0.12 * height) / 6, (0.09 * height) / 6, 0, height * 0.35, 7), R, space);
}

export function treeCrown(height: number, R: number, space?: Space): MeshData {
  return flat(
    [
      ...frustum(height * 0.28, 0, height * 0.25, height * 0.75, 9),
      ...frustum(height * 0.2, 0, height * 0.55, height, 9),
    ],
    R,
    space,
  );
}

/** A small house: box with a pitched roof, footprint w × d metres. */
export function houseWalls(w: number, d: number, h: number, R: number, space?: Space): MeshData {
  const x = w / 2;
  const z = d / 2;
  const q = (a: number[], b: number[], c: number[], e: number[]): number[][][] => [
    [a, b, c],
    [a, c, e],
  ];
  return flat(
    [
      ...q([-x, 0, z], [x, 0, z], [x, h, z], [-x, h, z]),
      ...q([x, 0, -z], [-x, 0, -z], [-x, h, -z], [x, h, -z]),
      ...q([x, 0, z], [x, 0, -z], [x, h, -z], [x, h, z]),
      ...q([-x, 0, -z], [-x, 0, z], [-x, h, z], [-x, h, -z]),
      [
        [-x, h, z],
        [x, h, z],
        [0, h + 0.4 * w, z],
      ],
      [
        [x, h, -z],
        [-x, h, -z],
        [0, h + 0.4 * w, -z],
      ],
    ],
    R,
    space,
  );
}

export function houseRoof(w: number, d: number, h: number, R: number, space?: Space): MeshData {
  const x = w / 2 + 0.2;
  const z = d / 2 + 0.2;
  const top = h + 0.4 * w;
  return flat(
    [
      [
        [-x, h - 0.1, z],
        [0, top, z],
        [0, top, -z],
      ],
      [
        [-x, h - 0.1, z],
        [0, top, -z],
        [-x, h - 0.1, -z],
      ],
      [
        [x, h - 0.1, -z],
        [0, top, -z],
        [0, top, z],
      ],
      [
        [x, h - 0.1, -z],
        [0, top, z],
        [x, h - 0.1, z],
      ],
    ],
    R,
    space,
  );
}
