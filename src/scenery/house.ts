import { type LayerName, layer } from "./layers";
import {
  type P3,
  type Surface,
  type TexturedMeshData,
  TexturedMeshBuilder,
  add,
  cross,
  norm,
  unit,
} from "../render/curved/textured-mesh";

/**
 * Houses built by a small shape grammar (after Müller et al. 2006): rules that replace a shape by more detailed ones.
 *   house  → main block, perhaps a wing, a porch, chimneys
 *   block  → plinth, four walls, gabled roof
 *   wall   → bays of equal width; bay → door, window or blank
 *   window → reveal, casement, sill, perhaps shutters
 * Blocks simply run into each other: the parts inside are never seen.
 */

type BayRule = "door" | "window" | "blank";

/** A gabled block; its ridge runs along z before it is turned. */
interface Block {
  /** Width across the ridge, length along it, height of the walls (m). */
  readonly width: number;
  readonly length: number;
  readonly height: number;
  /** Where its middle is, and whether its ridge runs along x instead of z. */
  readonly at?: readonly [number, number];
  readonly turned?: boolean;
  /** What the bays of its walls hold: gable at +z, gable at −z, long sides at +x and −x. */
  readonly bays: readonly [
    readonly BayRule[],
    readonly BayRule[],
    readonly BayRule[],
    readonly BayRule[],
  ];
}

export interface HouseStyle {
  readonly blocks: readonly Block[];
  readonly wall: LayerName;
  readonly roof: LayerName;
  /** Steepness of the roof: rise over run. */
  readonly pitch: number;
  /** Dark beams on the walls. */
  readonly timbered?: boolean;
  readonly shutters?: boolean;
  /** Middles (x, z) of the chimneys. */
  readonly chimneys: readonly (readonly [number, number])[];
  /** A little roof on posts over the door in the +z gable of the first block. */
  readonly porch?: boolean;
}

const { door, window: win, blank } = { door: "door", window: "window", blank: "blank" } as const;

export const HOUSES = {
  timbered: {
    blocks: [
      {
        width: 5,
        length: 6.2,
        height: 2.6,
        bays: [
          [win, door, win],
          [win, win],
          [win, blank, win],
          [win, win, win],
        ],
      },
    ],
    wall: "plaster",
    roof: "tiles",
    pitch: 1.15,
    timbered: true,
    chimneys: [[0.9, -1.2]],
  },
  brick: {
    blocks: [
      {
        width: 4.8,
        length: 6,
        height: 2.7,
        bays: [
          [win, door],
          [win, win],
          [win, win, win],
          [blank, blank, win],
        ],
      },
      {
        width: 3.4,
        length: 3.4,
        height: 2.4,
        at: [-2.9, -0.9],
        turned: true,
        bays: [[win], [win], [win], [win]],
      },
    ],
    wall: "brick",
    roof: "slate",
    pitch: 0.95,
    porch: true,
    chimneys: [[0, -2.55]],
  },
  boarded: {
    blocks: [
      {
        width: 4.6,
        length: 6,
        height: 2.6,
        bays: [
          [win, door, win],
          [win, win],
          [win, win, win],
          [win, blank, win],
        ],
      },
    ],
    wall: "planks",
    roof: "slate",
    pitch: 1,
    porch: true,
    chimneys: [[-0.5, 0.4]],
  },
  stone: {
    blocks: [
      {
        width: 4.8,
        length: 6.6,
        height: 2.4,
        bays: [[win, door, win], [win], [win, win, win], [win, win]],
      },
    ],
    wall: "stone",
    roof: "tiles",
    pitch: 1.05,
    shutters: true,
    chimneys: [
      [0, 2.75],
      [0, -2.75],
    ],
  },
} as const satisfies Record<string, HouseStyle>;

/** Metres of wall or roof per repeat of its picture. */
const METRES: Partial<Record<LayerName, number>> = { timber: 1.2, plaster: 3 };

export interface HouseDetail {
  /**
   * Longest edge of a triangle (m). A flat wall is laid into the curved space vertex by
   * vertex, so a long edge would leave gaps beside a wall that is cut more finely.
   */
  readonly cell: number;
  /** Set-back windows, sills, posts, and beams with sides. */
  readonly relief: boolean;
}

export const HOUSE_DETAIL: readonly HouseDetail[] = [
  { cell: 0.9, relief: true },
  { cell: 2, relief: false },
];

/** How far the plinth reaches into a ground that curves away below the flat floor (m). */
export const DEEP_FOOTING = 1.2;
const PLINTH = 0.28;
const EAVES = 0.38;
const ROOF_THICKNESS = 0.13;
const REVEAL = 0.13;

/** A flat rectangle: a corner and its two sides, seen from the side u × v points to. */
interface Rect {
  readonly o: P3;
  readonly u: P3;
  readonly v: P3;
}

type Uv = "metres" | readonly [number, number, number, number];

class Mason {
  readonly b = new TexturedMeshBuilder();

  constructor(
    readonly style: HouseStyle,
    readonly detail: HouseDetail,
    /** How far it reaches into the ground (m). */
    readonly footing: number,
  ) {}

  surface(name: LayerName, shade = 1): Surface {
    return { layer: layer(name), shade, tint: name === "plaster" || name === "planks" ? 1 : 0 };
  }

  /**
   * A rectangle in cells. `uv` is a part of the picture (x0, y0, x1, y1), or metres, measured
   * from `from` so that pieces of one wall share one pattern.
   */
  rect(
    { o, u, v }: Rect,
    name: LayerName,
    uv: Uv = "metres",
    shade: number | ((p: P3) => number) = 1,
    from: readonly [number, number] = [0, 0],
  ): void {
    const [lu, lv] = [norm(u), norm(v)];
    if (lu < 1e-6 || lv < 1e-6) return;
    const n = unit(cross(u, v));
    const [nu, nv] = [lu, lv].map((l) => Math.ceil(l / this.detail.cell - 1e-9));
    const size = METRES[name] ?? 2;
    const index: number[] = [];
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const [s, t] = [i / nu, j / nv];
        const p = add(add(o, u, s), v, t);
        const [x, y] =
          uv === "metres"
            ? [(from[0] + s * lu) / size, -(from[1] + t * lv) / size]
            : [uv[0] + s * (uv[2] - uv[0]), uv[3] + t * (uv[1] - uv[3])];
        const light = typeof shade === "number" ? shade : shade(p);
        index.push(this.b.vertex(p, n, x, y, this.surface(name, light)));
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = index[j * (nu + 1) + i];
        const b = index[j * (nu + 1) + i + 1];
        const c = index[(j + 1) * (nu + 1) + i + 1];
        const d = index[(j + 1) * (nu + 1) + i];
        this.b.triangle(a, b, c);
        this.b.triangle(a, c, d);
      }
  }

  /** A box from a corner and three sides (u × v points along w). `skip` leaves out its back. */
  box(o: P3, u: P3, v: P3, w: P3, name: LayerName, shade = 1, skip = false): void {
    const minus = (a: P3): P3 => [-a[0], -a[1], -a[2]];
    this.rect({ o: add(o, w), u, v }, name, "metres", shade);
    this.rect({ o: add(o, u), u: w, v }, name, "metres", 0.92 * shade);
    this.rect({ o: add(o, w), u: minus(w), v }, name, "metres", 0.92 * shade);
    this.rect({ o: add(add(o, v), w), u, v: minus(w) }, name, "metres", shade);
    this.rect({ o, u, v: w }, name, "metres", 0.6 * shade);
    if (!skip) this.rect({ o: add(o, u), u: minus(u), v }, name, "metres", shade);
  }
}

/** A frame on a wall: x to the right as seen from outside, y up, z out of the wall. */
interface WallFrame {
  readonly o: P3;
  readonly x: P3;
  readonly z: P3;
}

const UP: P3 = [0, 1, 0];
const scaled = (a: P3, s: number): P3 => [a[0] * s, a[1] * s, a[2] * s];
const on = (f: WallFrame, x: number, y: number, z = 0): P3 =>
  add(add(add(f.o, f.x, x), UP, y), f.z, z);

interface Opening {
  readonly kind: "door" | "window";
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

function openings(bays: readonly BayRule[], width: number, height: number): Opening[] {
  const bay = width / bays.length;
  return bays.flatMap((kind, i): Opening[] => {
    const middle = (i + 0.5) * bay;
    if (kind === "blank") return [];
    if (kind === "door") {
      const w = Math.min(0.95, bay - 0.3);
      return [{ kind, x: middle - w / 2, y: PLINTH, w, h: 2.02 }];
    }
    const w = Math.min(1.05, bay - 0.45);
    return [{ kind, x: middle - w / 2, y: height - 1.52, w, h: 1.2 }];
  });
}

/** Walls are darker near the ground and under the eaves. */
const wallShade =
  (height: number) =>
  (p: P3): number =>
    1 - 0.28 * Math.exp(-Math.max(0, p[1]) / 0.35) - 0.3 * Math.exp((p[1] - height) / 0.3);

function wall(
  m: Mason,
  f: WallFrame,
  width: number,
  height: number,
  bays: readonly BayRule[],
  gable: boolean,
): void {
  const { style, detail } = m;
  const holes = openings(bays, width, height);
  const shade = gable
    ? (p: P3) => 1 - 0.28 * Math.exp(-Math.max(0, p[1]) / 0.35)
    : wallShade(height);
  // Cut the wall along the edges of its openings and leave those cells out.
  const cuts = (ends: number[]): number[] =>
    [...new Set(ends.map((x) => Math.round(x * 1e4) / 1e4))].sort((a, b) => a - b);
  const xs = cuts([0, width, ...holes.flatMap((h) => [h.x, h.x + h.w])]);
  const ys = cuts([PLINTH, height, ...holes.flatMap((h) => [h.y, h.y + h.h])]);
  for (let j = 0; j + 1 < ys.length; j++)
    for (let i = 0; i + 1 < xs.length; i++) {
      const [x, y] = [(xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2];
      if (holes.some((h) => x > h.x && x < h.x + h.w && y > h.y && y < h.y + h.h)) continue;
      const u = scaled(f.x, xs[i + 1] - xs[i]);
      const v = scaled(UP, ys[j + 1] - ys[j]);
      m.rect({ o: on(f, xs[i], ys[j]), u, v }, style.wall, "metres", shade, [xs[i], ys[j]]);
    }
  // The plinth stands out a little and reaches into the ground.
  const p = 0.05;
  m.rect(
    {
      o: on(f, -p, -m.footing, p),
      u: scaled(f.x, width + 2 * p),
      v: scaled(UP, m.footing + PLINTH),
    },
    "stone",
    "metres",
    0.8,
  );
  m.rect({ o: on(f, -p, PLINTH, p), u: scaled(f.x, width + 2 * p), v: scaled(f.z, -p) }, "stone");
  for (const h of holes) opening(m, f, h);
  if (gable) gableTop(m, f, width, height);
  if (style.timbered) beams(m, f, width, height, holes, gable);
  else if (style.wall === "planks" && detail.relief)
    for (const x of [-0.03, width - 0.09])
      m.box(
        on(f, x, PLINTH),
        scaled(f.x, 0.12),
        scaled(UP, height - PLINTH),
        scaled(f.z, 0.03),
        "plaster",
        1,
        true,
      );
}

function opening(m: Mason, f: WallFrame, h: Opening): void {
  const depth = m.detail.relief ? REVEAL : 0;
  const u = scaled(f.x, h.w);
  const v = scaled(UP, h.h);
  m.rect({ o: on(f, h.x, h.y, -depth), u, v }, h.kind, [0, 0, 1, 1], 1);
  if (m.detail.relief) {
    // The sides of the hole in the wall.
    const inwards = scaled(f.z, -depth);
    const outwards = scaled(f.z, depth);
    m.rect({ o: on(f, h.x, h.y), u: inwards, v }, m.style.wall, "metres", 0.75);
    m.rect({ o: on(f, h.x + h.w, h.y, -depth), u: outwards, v }, m.style.wall, "metres", 0.75);
    m.rect({ o: on(f, h.x, h.y + h.h, -depth), u, v: outwards }, m.style.wall, "metres", 0.5);
    if (h.kind === "window")
      m.box(
        on(f, h.x - 0.07, h.y - 0.07, -depth),
        scaled(f.x, h.w + 0.14),
        scaled(UP, 0.07),
        scaled(f.z, depth + 0.07),
        m.style.wall === "planks" ? "plaster" : "stone",
      );
    else
      // A step, down into the ground.
      m.box(
        on(f, h.x - 0.25, -m.footing, -depth),
        scaled(f.x, h.w + 0.5),
        scaled(UP, m.footing + 0.17),
        scaled(f.z, depth + 0.6),
        "stone",
        0.95,
      );
  }
  if (m.style.shutters && h.kind === "window") {
    const w = 0.42;
    for (const x of [h.x - w - 0.03, h.x + h.w + 0.03])
      m.rect(
        { o: on(f, x, h.y, 0.04), u: scaled(f.x, w), v },
        "door",
        // The lower panels of the door's picture.
        [0.1, 0.375, 0.5, 0.955],
      );
  }
}

/** The triangle of wall under the roof, with a small window. */
function gableTop(m: Mason, f: WallFrame, width: number, height: number): void {
  const rise = (width / 2) * m.style.pitch;
  const s = m.surface(m.style.wall);
  const size = METRES[m.style.wall] ?? 2;
  const rows = Math.max(1, Math.ceil(rise / m.detail.cell));
  const across = Math.ceil(width / m.detail.cell);
  const ring = (j: number): number[] => {
    const t = j / rows;
    return Array.from({ length: across + 1 }, (_, i) => {
      const x = width * (0.5 + (i / across - 0.5) * (1 - t));
      const y = height + t * rise;
      const shade = 1 - 0.25 * Math.max(0, 1 - 6 * Math.min(i / across, 1 - i / across));
      return m.b.vertex(on(f, x, y), f.z, x / size, -y / size, { ...s, shade });
    });
  };
  let lower = ring(0);
  for (let j = 1; j <= rows; j++) {
    const upper = ring(j);
    for (let i = 0; i < across; i++) {
      // The rows get shorter, so the cells lean inwards: cut them along the shorter diagonal.
      const [a, b, c, d] = [lower[i], lower[i + 1], upper[i + 1], upper[i]];
      const left = 2 * i < across;
      m.b.triangle(a, b, left ? d : c);
      // The top row has shrunk to a point.
      if (j < rows) m.b.triangle(left ? b : a, c, d);
    }
    lower = upper;
  }
  if (rise < 1.6) return;
  const [w, h] = [0.72, 0.85];
  const x = width / 2 - w / 2;
  const y = height + (m.style.porch ? 0.8 : 0.3);
  const out = 0.05;
  if (m.detail.relief)
    m.box(
      on(f, x - 0.06, y - 0.06),
      scaled(f.x, w + 0.12),
      scaled(UP, h + 0.12),
      scaled(f.z, out - 0.01),
      m.style.timbered ? "timber" : "plaster",
      0.95,
      true,
    );
  m.rect({ o: on(f, x, y, out), u: scaled(f.x, w), v: scaled(UP, h) }, "window", [0, 0, 1, 1]);
}

function beams(
  m: Mason,
  f: WallFrame,
  width: number,
  height: number,
  holes: readonly Opening[],
  gable: boolean,
): void {
  const thick = 0.15;
  const out = 0.035;
  /** A beam from a to b on the wall, `t` wide. */
  const beam = (x0: number, y0: number, x1: number, y1: number, t = thick): void => {
    const d = unit([x1 - x0, y1 - y0, 0]);
    const along = add(scaled(f.x, x1 - x0), UP, y1 - y0);
    const sideways = add(scaled(f.x, -d[1] * t), UP, d[0] * t);
    const o = add(on(f, x0, y0), sideways, -0.5);
    if (m.detail.relief) m.box(o, along, sideways, scaled(f.z, out), "timber", 1, true);
    else m.rect({ o: add(o, f.z, out), u: along, v: sideways }, "timber");
  };
  const [low, high] = [PLINTH + thick / 2, height - thick / 2];
  const doorAt = holes.find((h) => h.kind === "door");
  if (doorAt) {
    beam(0, low, doorAt.x, low);
    beam(doorAt.x + doorAt.w, low, width, low);
  } else beam(0, low, width, low);
  beam(0, high, width, high);
  const posts = [thick / 2, width - thick / 2];
  // Beside each opening, unless there is a post already.
  for (const x of holes.flatMap((h) => [h.x - thick / 2, h.x + h.w + thick / 2]))
    if (posts.every((p) => Math.abs(p - x) > 1.6 * thick)) posts.push(x);
  posts.sort((a, b) => a - b);
  for (const x of posts) beam(x, low, x, high);
  // A rail under and over every window, and braces in the wide panels between them.
  for (const h of holes)
    for (const y of h.kind === "door" ? [h.y + h.h + 0.06] : [h.y - 0.12, h.y + h.h + 0.06])
      beam(h.x, y, h.x + h.w, y, 0.11);
  for (let i = 0; i + 1 < posts.length; i++) {
    const [a, b] = [posts[i], posts[i + 1]];
    const free = holes.every((h) => h.x > b || h.x + h.w < a);
    if (free && b - a > 0.45 && b - a < 1.6) beam(a, low, b, high, 0.12);
    else if (free && b - a >= 1.6) {
      beam((a + b) / 2, low, (a + b) / 2, high);
      beam(a, low, (a + b) / 2, high, 0.12);
      beam(b, low, (a + b) / 2, high, 0.12);
    }
  }
  if (!gable) return;
  const rise = (width / 2) * m.style.pitch;
  const collar = height + 1.3;
  const half = (width / 2) * (1 - (collar - height) / rise);
  beam(width / 2 - half, collar, width / 2 + half, collar);
  beam(width / 2, collar, width / 2, height + rise - 0.1);
  for (const side of [-1, 1]) {
    beam(width / 2 + 0.52 * side, height, width / 2 + 0.52 * side, collar);
    beam(width / 2 + 1.5 * side, height, width / 2 + 0.6 * side, collar - 0.1, 0.12);
  }
}

/** A gabled roof over a span along `x` and a length along `z`, both centred on o at the eaves. */
function gabledRoof(
  m: Mason,
  o: P3,
  x: P3,
  z: P3,
  span: number,
  length: number,
  overhang: number,
  thickness = ROOF_THICKNESS,
): void {
  const { pitch, roof } = m.style;
  const verge = 0.7 * overhang;
  const long = length + 2 * verge;
  const run = span / 2 + overhang;
  for (const side of [-1, 1]) {
    const eave = add(add(o, x, side * run), UP, -overhang * pitch);
    const slope = add(scaled(x, -side * run), UP, run * pitch);
    const n = unit(add(scaled(x, side * pitch), UP));
    // The upper side, seen from outside: to the right along the eave, then up the slope.
    const right = scaled(z, -side * long);
    const start = add(eave, z, side * (length / 2 + verge));
    const top = add(start, n, thickness);
    m.rect({ o: top, u: right, v: slope }, roof);
    if (thickness > 0.05) {
      const under = add(start, right);
      m.rect({ o: under, u: scaled(right, -1), v: slope }, "timber", "metres", 0.5);
      m.rect({ o: start, u: right, v: scaled(n, thickness) }, "timber", "metres", 0.8);
      const edge = scaled(n, thickness);
      m.rect({ o: start, u: edge, v: slope }, "timber", "metres", 0.95);
      m.rect({ o: add(under, edge), u: scaled(edge, -1), v: slope }, "timber", "metres", 0.95);
    }
  }
  if (!m.detail.relief) return;
  // Ridge tiles.
  const ridge = add(o, UP, (span / 2) * pitch + thickness * Math.hypot(1, pitch) + 0.03);
  for (const side of [-1, 1]) {
    const start = add(ridge, z, (side * long) / 2);
    const right = scaled(z, -side * long);
    const low = add(scaled(x, side * 0.14), UP, -0.14 * pitch);
    m.rect({ o: add(start, low), u: right, v: scaled(low, -1) }, roof, [0.06, 0.32, 3, 0.42], 0.92);
  }
}

function block(m: Mason, k: Block): void {
  const { width, length, height } = k;
  const x: P3 = k.turned ? [0, 0, -1] : [1, 0, 0];
  const z: P3 = k.turned ? [1, 0, 0] : [0, 0, 1];
  const centre: P3 = [k.at?.[0] ?? 0, 0, k.at?.[1] ?? 0];
  const back = (a: P3): P3 => scaled(a, -1);
  /** The wall towards `out`, whose right-hand direction is `right`. */
  const side = (out: P3, right: P3, wide: number, deep: number): WallFrame => ({
    o: add(add(centre, out, deep / 2), right, -wide / 2),
    x: right,
    z: out,
  });
  wall(m, side(z, x, width, length), width, height, k.bays[0], true);
  wall(m, side(back(z), back(x), width, length), width, height, k.bays[1], true);
  wall(m, side(x, back(z), length, width), length, height, k.bays[2], false);
  wall(m, side(back(x), z, length, width), length, height, k.bays[3], false);
  gabledRoof(m, add(centre, UP, height), x, z, width, length, EAVES);
}

function chimney(m: Mason, [x, z]: readonly [number, number]): void {
  const main = m.style.blocks[0];
  const ridge = main.height + (main.width / 2) * m.style.pitch;
  const [w, d] = [0.62, 0.62];
  const top = ridge + 0.65;
  const low = main.height + 0.2;
  const name = m.style.wall === "stone" ? "stone" : "brick";
  const at = (s: number, y: number): P3 => [x - (s * w) / 2, y, z - (s * d) / 2];
  const side = (s: number): [P3, P3] => [
    [s * w, 0, 0],
    [0, 0, s * d],
  ];
  const [u, v] = side(1);
  m.box(at(1, low), u, [0, top - low, 0], v, name);
  const [cu, cv] = side(1.22);
  m.box(at(1.22, top - 0.16), cu, [0, 0.16, 0], cv, "stone", 1.0);
  if (!m.detail.relief) return;
  const [pu, pv] = side(0.42);
  m.box(at(0.42, top), pu, [0, 0.28, 0], pv, "tiles", 0.85);
}

function porch(m: Mason): void {
  const main = m.style.blocks[0];
  const at = openings(main.bays[0], main.width, main.height).find((h) => h.kind === "door");
  if (!at) return;
  const x = at.x + at.w / 2 - main.width / 2;
  const front = main.length / 2;
  const [span, deep, high] = [1.7, 1.15, 2.42];
  gabledRoof(m, [x, high, front + deep / 2 - 0.1], [1, 0, 0], [0, 0, 1], span, deep, 0.16, 0.08);
  const post = 0.11;
  for (const s of [-1, 1]) {
    const px = x + s * (span / 2 - 0.1) - post / 2;
    const pz = front + deep - 0.25;
    m.box([px, -m.footing, pz], [post, 0, 0], [0, high + m.footing, 0], [0, 0, post], "timber");
    m.box([px, high - post, front], [post, 0, 0], [0, post, 0], [0, 0, deep - 0.1], "timber", 0.8);
  }
  // The little gable, boarded.
  const rise = (span / 2) * m.style.pitch;
  const z = front + deep - 0.16;
  const corners: P3[] = [
    [x - span / 2, high, z],
    [x, high, z],
    [x + span / 2, high, z],
    [x, high + rise, z],
  ];
  const s = m.surface("timber", 0.95);
  const [a, b, c, d] = corners.map((p) => m.b.vertex(p, [0, 0, 1], p[0], -p[1], s));
  m.b.triangle(a, b, d);
  m.b.triangle(b, c, d);
  // A lintel to close the front.
  m.box(add(corners[0], UP, -post), [span, 0, 0], [0, post, 0], [0, 0, 0.09], "timber");
}

export function houseMeshes(style: HouseStyle, footing = DEEP_FOOTING): TexturedMeshData[] {
  return HOUSE_DETAIL.map((detail) => {
    const m = new Mason(style, detail, footing);
    for (const k of style.blocks) block(m, k);
    for (const c of style.chimneys) chimney(m, c);
    if (style.porch) porch(m);
    return m.b.build();
  });
}
