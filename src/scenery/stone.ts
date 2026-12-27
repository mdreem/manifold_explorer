import { field, spaceWaves } from "../ground/relief";
import { seeded } from "../math/random";
import {
  type P3,
  type TexturedMeshData,
  TexturedMeshBuilder,
  add,
  cross,
  dot,
  mix,
  unit,
} from "../render/curved/textured-mesh";
import { layer } from "./layers";

/**
 * Stones. A block that broke off the rock is what is left between a few flat cracks, so a stone
 * starts as the room between random planes. Weather then rounds its edges and roughens its faces.
 */
export interface StoneStyle {
  readonly seed: number;
  /** Number of planes; the fewer, the more angular. */
  readonly planes: number;
  /** Sharpness of the edges: about 8 for a boulder from a river, 40 for one that just broke off. */
  readonly sharp: number;
  /** Half its size along x, y and z (m). */
  readonly size: P3;
  /** How bright it is, up to 1. */
  readonly light: number;
}

export const STONES: readonly StoneStyle[] = [
  { seed: 1, planes: 13, sharp: 11, size: [0.52, 0.4, 0.45], light: 0.95 },
  { seed: 2, planes: 9, sharp: 26, size: [0.5, 0.42, 0.42], light: 0.85 },
  { seed: 3, planes: 11, sharp: 20, size: [0.62, 0.27, 0.48], light: 1 },
  { seed: 4, planes: 10, sharp: 34, size: [0.42, 0.52, 0.4], light: 0.8 },
  { seed: 5, planes: 16, sharp: 15, size: [0.56, 0.36, 0.42], light: 0.9 },
];

/** No part of a stone is further than this from its foot (m). */
export const STONE_REACH = 1.1;

/** How often the faces of an icosahedron are cut in four, and from which distance on (m). */
export const STONE_DETAIL = [
  { cuts: 4, from: 0 },
  { cuts: 3, from: 6 },
  { cuts: 2, from: 15 },
  { cuts: 1, from: 45 },
] as const;

/** The point of a stone's surface in a direction from its middle, and how deep in a hollow it is. */
type Skin = (direction: P3) => { p: P3; hollow: number };

function skinOf({ seed, planes, sharp, size }: StoneStyle): Skin {
  const rnd = seeded(900 + seed);
  // Evenly spread over the sphere (a Fibonacci lattice) and then pushed about, so that no two
  // planes nearly coincide and none is missing on one side.
  const cuts = Array.from({ length: planes }, (_, i) => {
    const y = 1 - (2 * i + 1) / planes;
    const s = Math.sqrt(1 - y * y);
    const a = i * Math.PI * (3 - Math.sqrt(5));
    const push = () => 0.7 * (rnd() - 0.5);
    const n = unit([s * Math.cos(a) + push(), y + push(), s * Math.sin(a) + push()]);
    return { n, distance: 0.78 + 0.27 * rnd() };
  });
  const dents = field(spaceWaves([0.7, 1.4], 14, rnd));
  const rough = field(spaceWaves([0.16, 0.4], 24, rnd));
  const grit = field(spaceWaves([0.07, 0.13], 24, rnd));
  return (direction) => {
    const d = unit(direction);
    // The nearest plane in this direction, as a smooth minimum: a p-norm of the inverse
    // distances (Ricci 1973).
    let sum = 0;
    for (const c of cuts) sum += Math.max(0, dot(d, c.n) / c.distance) ** sharp;
    const block = sum ** (-1 / sharp);
    const at: P3 = [block * d[0], block * d[1], block * d[2]];
    const [a, b, c] = [dents(at), rough(at), grit(at)];
    const r = block * (1 + 0.035 * a + 0.014 * b + 0.005 * c);
    return {
      p: [r * d[0] * size[0], r * d[1] * size[1], r * d[2] * size[2]],
      hollow: -(0.3 * a + 0.45 * b + 0.35 * c),
    };
  };
}

interface Ball {
  readonly points: P3[];
  readonly faces: (readonly [number, number, number])[];
}

const GOLDEN = (1 + Math.sqrt(5)) / 2;
const ICOSAHEDRON: Ball = {
  points: (
    [
      [-1, GOLDEN, 0],
      [1, GOLDEN, 0],
      [-1, -GOLDEN, 0],
      [1, -GOLDEN, 0],
      [0, -1, GOLDEN],
      [0, 1, GOLDEN],
      [0, -1, -GOLDEN],
      [0, 1, -GOLDEN],
      [GOLDEN, 0, -1],
      [GOLDEN, 0, 1],
      [-GOLDEN, 0, -1],
      [-GOLDEN, 0, 1],
    ] satisfies P3[]
  ).map(unit),
  // prettier-ignore
  faces: [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ],
};

/** Every face cut in four, `cuts` times over. The points of a coarse ball are also in a finer one. */
function ball(cuts: number): Ball {
  let { faces } = ICOSAHEDRON;
  const points = [...ICOSAHEDRON.points];
  for (let i = 0; i < cuts; i++) {
    const middles = new Map<string, number>();
    const middle = (a: number, b: number): number => {
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      const known = middles.get(key);
      if (known !== undefined) return known;
      middles.set(key, points.length);
      return points.push(unit(mix(points[a], points[b], 0.5))) - 1;
    };
    faces = faces.flatMap(([a, b, c]) => {
      const [ab, bc, ca] = [middle(a, b), middle(b, c), middle(c, a)];
      return [
        [a, ab, ca],
        [b, bc, ab],
        [c, ca, bc],
        [ab, bc, ca],
      ] as const;
    });
  }
  return { points, faces };
}

const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export interface Bed {
  /** How far the stone reaches into the ground (m); it is cut flat there. */
  readonly deep: number;
}

/**
 * A stone with one mesh per level of detail. In a `bed` it lies on the ground at the origin, and
 * the instance's tint is the colour of the moss on it. Without one it floats around the origin,
 * and the tint colours all of it.
 */
export function stoneMeshes(style: StoneStyle, bed?: Bed): TexturedMeshData[] {
  const skin = skinOf(style);
  const moss = field(spaceWaves([0.25, 0.7], 12, seeded(950 + style.seed)));
  const surface = { layer: layer("rock") };
  // Nearly half of it is in the ground, or less where the ground is thin.
  const lift = bed ? 0.22 * style.size[1] : 0;
  const deep = bed?.deep ?? Infinity;

  const look = (direction: P3) => {
    const { p, hollow } = skin(direction);
    // The normal comes from the true surface and not from the triangles, so the light on a stone
    // stays the same when its level of detail changes.
    const x = unit(cross(direction, Math.abs(direction[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    const z = cross(x, direction);
    const e = 0.02;
    const across = (d: P3): P3 =>
      add(skin(add(direction, d, e)).p, skin(add(direction, d, -e)).p, -1);
    const n = unit(cross(across(z), across(x)));
    const at: P3 = [p[0], Math.max(p[1] + lift, -deep), p[2]];
    let shade = style.light * (0.88 - 0.16 * hollow);
    let tint = 1;
    if (bed) {
      // Little light gets to where the stone meets the ground, and earth sticks to it there.
      shade *= 0.6 + 0.4 * smoothstep(-0.02, 0.16, at[1]);
      tint = 0.85 * smoothstep(0.35, 0.95, n[1] + 0.28 * moss(p) + 0.12 * hollow - 0.12);
    }
    return { p: at, n, shade: Math.max(0, Math.min(1, shade)), tint };
  };

  return STONE_DETAIL.map(({ cuts }) => {
    const { points, faces } = ball(cuts);
    const looks = points.map(look);
    const b = new TexturedMeshBuilder();
    const placed = new Map<number, number>();
    for (const face of faces) {
      // The picture is laid on from the side that the face looks to (box mapping).
      const n = face.reduce<P3>((sum, i) => add(sum, looks[i].n), [0, 0, 0]).map(Math.abs);
      const side = n.indexOf(Math.max(...n));
      const [a, c, d] = face.map((i) => {
        const key = 3 * i + side;
        let v = placed.get(key);
        if (v === undefined) {
          const { p, n, shade, tint } = looks[i];
          const [s, t] = [p[(side + 1) % 3], p[(side + 2) % 3]];
          v = b.vertex(p, n, s + 0.37 * side, t + 0.61 * side, { ...surface, shade, tint });
          placed.set(key, v);
        }
        return v;
      });
      b.triangle(a, c, d);
    }
    return b.build();
  });
}
