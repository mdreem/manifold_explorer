import { type P3, type TexturedMeshData, add } from "../render/curved/textured-mesh";
import { Draft, type Finish, UP, scaled } from "./draft";
import type { CityLayer } from "./layers";

/**
 * Town buildings from a small split grammar (Wonka et al. 2003, Müller et al. 2006):
 *   building → four sides and a roof
 *   side     → storeys → bays → window, door, shop or blank
 *   window   → reveal, picture, sill, perhaps a surround and a balcony
 * They stand wall to wall on square lots; only sides towards a street are elaborate.
 */

/** Side of a lot (m), five bays of 3 m. */
export const LOT = 15;
const BAY = 3;
const GROUND_FLOOR = 4.2;
const REVEAL = 0.18;

type SideKind = "street" | "court" | "blank";

export interface BuildingStyle {
  readonly storeys: number;
  /** Height of the upper storeys (m). */
  readonly storey: number;
  readonly wall: CityLayer;
  /** Material of the ground floor. */
  readonly base: CityLayer;
  readonly roof: "mansard" | "flat";
  /** Width and height of a window (m), and the height of its sill. */
  readonly window: readonly [number, number, number];
  readonly picture?: CityLayer;
  readonly surrounds?: boolean;
  /** Storeys with balconies, counted from 1 above the ground floor. */
  readonly balconies?: readonly number[];
  readonly shops?: boolean;
  /** Sides towards +z, +x, −z and −x. */
  readonly sides: readonly [SideKind, SideKind, SideKind, SideKind];
}

const ROW = ["street", "blank", "court", "blank"] as const;
const CORNER = ["street", "street", "blank", "blank"] as const;

const STUCCO = {
  storey: 3.4,
  wall: "plaster",
  base: "ashlar",
  roof: "mansard",
  window: [1.15, 2, 0.75],
  surrounds: true,
} as const;
const BRICK = {
  storey: 3.3,
  wall: "brick",
  base: "brick",
  roof: "flat",
  window: [1.25, 1.85, 0.8],
} as const;
const STONE = {
  storey: 3.5,
  wall: "ashlar",
  base: "ashlar",
  roof: "mansard",
  window: [1.2, 2.3, 0.35],
  surrounds: true,
} as const;
const MODERN = {
  storey: 3.1,
  wall: "concrete",
  base: "concrete",
  roof: "flat",
  window: [2.2, 1.7, 0.8],
  picture: "darkGlass",
} as const;

/** The buildings of the city's blocks: first those for a row, then those for a corner. */
export const ROWS: readonly BuildingStyle[] = [
  { ...STUCCO, storeys: 4, shops: true, sides: ROW, balconies: [1] },
  { ...STUCCO, storeys: 3, sides: ROW },
  { ...BRICK, storeys: 5, shops: true, sides: ROW },
  { ...BRICK, storeys: 3, sides: ROW },
  { ...STONE, storeys: 4, shops: true, sides: ROW, balconies: [1, 4] },
  { ...MODERN, storeys: 6, shops: true, sides: ROW, balconies: [1, 2, 3, 4, 5, 6] },
];
export const CORNERS: readonly BuildingStyle[] = [
  { ...STUCCO, storeys: 5, shops: true, sides: CORNER, balconies: [1, 4] },
  { ...BRICK, storeys: 4, shops: true, sides: CORNER },
  { ...STONE, storeys: 5, shops: true, sides: CORNER, balconies: [1, 5] },
  { ...MODERN, storeys: 8, shops: true, sides: CORNER },
];

/** A wall as seen from outside: x to the right, y up, z out of the wall. */
interface WallFrame {
  readonly o: P3;
  readonly x: P3;
  readonly z: P3;
}
const on = (f: WallFrame, x: number, y: number, z = 0): P3 =>
  add(add(add(f.o, f.x, x), UP, y), f.z, z);

interface Opening {
  readonly kind: "window" | "door" | "shop";
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const cuts = (ends: readonly number[]): number[] =>
  [...new Set(ends.map((x) => Math.round(x * 1e4) / 1e4))].sort((a, b) => a - b);

/** One storey of a wall with its openings. The cuts run right across, so no edge is halved. */
export function storeyWall(
  d: Draft,
  f: WallFrame,
  width: number,
  y0: number,
  y1: number,
  holes: readonly Opening[],
  wall: CityLayer,
  shade: Finish["shade"],
): void {
  const xs = cuts([0, width, ...holes.flatMap((h) => [h.x, h.x + h.w])]);
  const ys = cuts([y0, y1, ...holes.flatMap((h) => [h.y, h.y + h.h])]);
  for (let j = 0; j + 1 < ys.length; j++)
    for (let i = 0; i + 1 < xs.length; i++) {
      const [x, y] = [(xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2];
      if (holes.some((h) => x > h.x && x < h.x + h.w && y > h.y && y < h.y + h.h)) continue;
      d.rect(
        on(f, xs[i], ys[j]),
        scaled(f.x, xs[i + 1] - xs[i]),
        scaled(UP, ys[j + 1] - ys[j]),
        wall,
        { from: [xs[i], ys[j]], shade, tint: wall === "plaster" ? 1 : 0 },
      );
    }
}

function openingParts(d: Draft, f: WallFrame, h: Opening, s: BuildingStyle, street: boolean): void {
  const depth = d.relief ? REVEAL : 0;
  const [u, v] = [scaled(f.x, h.w), scaled(UP, h.h)];
  const picture =
    h.kind === "window" ? (s.picture ?? "sash") : h.kind === "door" ? "entrance" : "shop";
  d.rect(on(f, h.x, h.y, -depth), u, v, picture, { uv: [0, 0, 1, 1] });
  if (!d.relief) return;
  const out = scaled(f.z, depth);
  const back = scaled(f.z, -depth);
  const side: CityLayer = h.y > GROUND_FLOOR ? s.wall : s.base;
  const tint = side === "plaster" ? 1 : 0;
  d.rect(on(f, h.x, h.y), back, v, side, { shade: 0.72, tint });
  d.rect(on(f, h.x + h.w, h.y, -depth), out, v, side, { shade: 0.72, tint });
  d.rect(on(f, h.x, h.y + h.h, -depth), u, out, side, { shade: 0.5, tint });
  if (h.kind !== "window") {
    // A step.
    d.box(on(f, h.x, h.y - 0.12, -depth), u, scaled(UP, 0.12), scaled(f.z, depth + 0.12), "ashlar");
    return;
  }
  d.box(
    on(f, h.x - 0.08, h.y - 0.09, -depth),
    scaled(f.x, h.w + 0.16),
    scaled(UP, 0.09),
    scaled(f.z, depth + 0.09),
    s.wall === "concrete" ? "concrete" : "ashlar",
  );
  if (!street) return;
  if (s.surrounds) {
    const t = 0.16;
    for (const x of [h.x - t, h.x + h.w])
      d.box(on(f, x, h.y), scaled(f.x, t), scaled(UP, h.h), scaled(f.z, 0.05), "enamel", {
        shade: 0.93,
      });
    d.box(
      on(f, h.x - t - 0.06, h.y + h.h),
      scaled(f.x, h.w + 2 * t + 0.12),
      scaled(UP, 0.2),
      scaled(f.z, 0.13),
      "enamel",
      { shade: 0.95 },
    );
  } else if (s.wall === "brick") {
    d.box(
      on(f, h.x - 0.14, h.y + h.h),
      scaled(f.x, h.w + 0.28),
      scaled(UP, 0.26),
      scaled(f.z, 0.03),
      "ashlar",
    );
  }
}

function balcony(d: Draft, f: WallFrame, x: number, y: number, w: number, solid: boolean): void {
  const deep = 0.85;
  const [u, z] = [scaled(f.x, w), scaled(f.z, deep)];
  d.box(on(f, x, y - 0.14), u, scaled(UP, 0.14), z, solid ? "concrete" : "ashlar");
  if (!d.relief) return;
  if (solid) {
    d.box(
      on(f, x, y, deep - 0.06),
      u,
      scaled(UP, 0.95),
      scaled(f.z, 0.06),
      "enamel",
      { tint: 1, shade: 0.9 },
      true,
    );
    for (const at of [x, x + w - 0.05])
      d.box(on(f, at, y), scaled(f.x, 0.05), scaled(UP, 0.95), z, "enamel", {
        tint: 1,
        shade: 0.85,
      });
    return;
  }
  const t = 0.035;
  for (const h of [0.08, 0.96])
    d.box(on(f, x, y + h, deep - 0.06), u, scaled(UP, t), scaled(f.z, t), "iron", {}, true);
  for (let i = 0, n = Math.round(w / 0.17); i <= n; i++)
    d.box(
      on(f, x + ((w - 0.02) * i) / n, y, deep - 0.055),
      scaled(f.x, 0.02),
      scaled(UP, 0.97),
      scaled(f.z, 0.02),
      "iron",
      {},
      true,
    );
  for (const at of [x, x + w - t])
    d.box(on(f, at, y + 0.96), scaled(f.x, t), scaled(UP, t), z, "iron");
}

/** Walls are darker near the street and under the eaves. */
const wallShade = (height: number) => (p: P3) =>
  1 - 0.22 * Math.exp(-Math.max(0, p[1]) / 1.2) - 0.25 * Math.exp((p[1] - height) / 0.6);

function side(d: Draft, f: WallFrame, s: BuildingStyle, kind: SideKind, height: number): void {
  const shade = wallShade(height);
  const street = kind === "street";
  const bays = LOT / BAY;
  const floors = Array.from({ length: s.storeys + 1 }, (_, i) => ({
    i,
    y0: i === 0 ? 0 : GROUND_FLOOR + (i - 1) * s.storey,
    y1: GROUND_FLOOR + i * s.storey,
  }));
  const [ww, wh, sill] = s.window;
  for (const { i, y0, y1 } of floors) {
    const holes: Opening[] = [];
    if (kind !== "blank")
      for (let b = 0; b < bays; b++) {
        const middle = (b + 0.5) * BAY;
        if (i > 0) holes.push({ kind: "window", x: middle - ww / 2, y: y0 + sill, w: ww, h: wh });
        else if (street && b === 2)
          holes.push({ kind: "door", x: middle - 0.8, y: 0.14, w: 1.6, h: 2.9 });
        else if (street && s.shops)
          holes.push({ kind: "shop", x: middle - 1.3, y: 0.45, w: 2.6, h: 2.6 });
        else
          holes.push({ kind: "window", x: middle - ww / 2, y: 1.2, w: ww, h: Math.min(wh, 2.1) });
      }
    storeyWall(d, f, LOT, y0, y1, holes, i === 0 && kind !== "blank" ? s.base : s.wall, shade);
    for (const h of holes) openingParts(d, f, h, s, street);
    if (!street) continue;
    if (i > 0 && s.balconies?.includes(i)) {
      const solid = s.wall === "concrete";
      for (let b = 0; b < bays; b++)
        if (solid ? b % 2 === 0 : true)
          balcony(d, f, b * BAY + (solid ? 0.2 : 0.55), y0 + 0.14, solid ? 2.6 : 1.9, solid);
    }
  }
  if (!street) return;
  // A string course over the ground floor hides the joint, and a cornice under the roof.
  const ledge = (y: number, h: number, out: number, name: CityLayer): void =>
    d.box(on(f, -out, y), scaled(f.x, LOT + 2 * out), scaled(UP, h), scaled(f.z, out), name);
  const trim: CityLayer = s.wall === "concrete" ? "concrete" : "ashlar";
  ledge(GROUND_FLOOR - 0.12, 0.26, 0.14, trim);
  if (s.roof === "mansard") {
    ledge(height - 0.5, 0.2, 0.18, "enamel");
    ledge(height - 0.3, 0.3, 0.42, "enamel");
  } else {
    ledge(height - 0.22, 0.24, 0.16, trim);
  }
  if (!s.shops || !d.relief) return;
  for (const b of [0, 1, 3, 4]) {
    const x = b * BAY + 0.15;
    d.box(on(f, x, 3.2), scaled(f.x, 2.7), scaled(UP, 0.55), scaled(f.z, 0.1), "enamel", {
      tint: 1,
      shade: 0.55,
    });
    if ((b + s.storeys) % 2 === 0) {
      const [a, e] = [on(f, x, 3.15, 0.1), on(f, x, 2.65, 1.35)];
      const w = scaled(f.x, 2.7);
      d.quad(e, add(e, w), add(a, w), a, "awning", { uv: [0, 0, 1, 1] });
      d.rect(add(e, UP, -0.18), w, scaled(UP, 0.18), "awning", { uv: [0, 0, 1, 0.1], shade: 0.9 });
    }
  }
}

function mansard(d: Draft, s: BuildingStyle, height: number): void {
  const rise = 2.7;
  const inset = (k: number): number => (s.sides[k] === "street" ? 1 : 0);
  const h = LOT / 2;
  // Corners in the order (+x,+z), (+x,−z), (−x,−z), (−x,+z).
  const low: P3[] = [
    [h, height, h],
    [h, height, -h],
    [-h, height, -h],
    [-h, height, h],
  ];
  const top = height + rise;
  const high: P3[] = [
    [h - inset(1), top, h - inset(0)],
    [h - inset(1), top, -h + inset(2)],
    [-h + inset(3), top, -h + inset(2)],
    [-h + inset(3), top, h - inset(0)],
  ];
  // Sides +z, +x, −z, −x, each from its left to its right corner as seen from outside.
  for (const [k, l, r] of [
    [0, 3, 0],
    [1, 0, 1],
    [2, 1, 2],
    [3, 2, 3],
  ]) {
    const slope = s.sides[k] !== "blank";
    d.quad(low[l], low[r], high[r], high[l], slope ? "slate" : s.wall, {
      tint: slope || s.wall !== "plaster" ? 0 : 1,
      shade: slope ? 1 : 0.9,
    });
  }
  d.quad(high[3], high[0], high[1], high[2], "gravel", { shade: 0.9 });
  if (!d.relief) return;
  // Dormers.
  for (const [k, z, x] of [
    [0, [0, 0, 1], [1, 0, 0]],
    [1, [1, 0, 0], [0, 0, -1]],
  ] as [number, P3, P3][]) {
    if (s.sides[k] !== "street") continue;
    const f: WallFrame = { o: add(scaled(z, h), x, -h), x, z };
    for (let b = 0; b < LOT / BAY; b++) {
      const mid = (b + 0.5) * BAY;
      const o = on(f, mid - 0.7, height + 0.35, -1.3);
      d.box(o, scaled(x, 1.4), scaled(UP, 1.75), scaled(z, 1.1), "enamel", { shade: 0.92 });
      d.rect(on(f, mid - 0.52, height + 0.5, -0.185), scaled(x, 1.04), scaled(UP, 1.45), "sash", {
        uv: [0, 0, 1, 1],
      });
      d.box(
        on(f, mid - 0.82, height + 2.1, -1.4),
        scaled(x, 1.64),
        scaled(UP, 0.12),
        scaled(z, 1.35),
        "slate",
      );
    }
  }
  for (const [x, z] of [
    [-6.9, 2.5],
    [-6.9, -4],
  ]) {
    d.block([x, top, z], [0.8, 1.5, 1.9], "brick");
    for (const dz of [-0.6, 0, 0.6])
      d.turned(
        [x, z + dz],
        [
          [top + 1.5, 0.13],
          [top + 1.95, 0.1],
          [top + 1.95, 0],
        ],
        8,
        "brick",
        { shade: 0.85 },
      );
  }
}

function flatRoof(d: Draft, s: BuildingStyle, height: number): void {
  const h = LOT / 2;
  const [t, up] = [0.3, 0.85];
  d.rect([-h, height, h], [LOT, 0, 0], [0, 0, -LOT], "gravel", { shade: 0.88 });
  const finish: Finish = { tint: 0, shade: 0.95 };
  d.box([-h, height, h - t], [LOT, 0, 0], [0, up, 0], [0, 0, t], s.wall, finish, true);
  d.box([h - t, height, h], [0, 0, -LOT], [0, up, 0], [t, 0, 0], s.wall, finish, true);
  d.box([h, height, -h + t], [-LOT, 0, 0], [0, up, 0], [0, 0, -t], s.wall, finish, true);
  d.box([-h + t, height, -h], [0, 0, LOT], [0, up, 0], [-t, 0, 0], s.wall, finish, true);
  d.block([-2, height, -3], [3.4, 2.5, 3], s.wall, { shade: 0.95 });
  if (!d.relief) return;
  for (const [x, z] of [
    [3.4, 2],
    [3.4, 4.2],
    [-4.6, 3.6],
  ])
    d.block([x, height, z], [1.7, 1.15, 1.2], "enamel", { shade: 0.75 });
  if (s.wall === "brick") {
    // A water tank on legs.
    for (const [x, z] of [
      [2.6, -4.6],
      [4.6, -4.6],
      [2.6, -2.6],
      [4.6, -2.6],
    ])
      d.block([x, height, z], [0.14, 2.2, 0.14], "iron");
    d.turned(
      [3.6, -3.6],
      [
        [height + 2.2, 0],
        [height + 2.2, 1.5],
        [height + 4.6, 1.5],
        [height + 5.5, 0],
      ],
      16,
      "entrance",
      { shade: 0.9 },
    );
  }
}

export const eavesHeight = (s: BuildingStyle): number => GROUND_FLOOR + s.storeys * s.storey;

/** Levels of detail: cells (m) and small parts. */
const DETAIL = [
  { cell: 1.2, relief: true },
  { cell: 3.5, relief: false },
] as const;

const h2 = LOT / 2;
const FRAMES: readonly WallFrame[] = [
  { o: [-h2, 0, h2], x: [1, 0, 0], z: [0, 0, 1] },
  { o: [h2, 0, h2], x: [0, 0, -1], z: [1, 0, 0] },
  { o: [h2, 0, -h2], x: [-1, 0, 0], z: [0, 0, -1] },
  { o: [-h2, 0, -h2], x: [0, 0, 1], z: [-1, 0, 0] },
];

/** A building on its lot, centred on the origin, with its front towards +z. */
export function buildingMeshes(s: BuildingStyle): TexturedMeshData[] {
  const height = eavesHeight(s);
  return DETAIL.map(({ cell, relief }) => {
    const d = new Draft(cell, relief);
    FRAMES.forEach((f, k) => side(d, f, s, s.sides[k], height));
    if (s.roof === "mansard") mansard(d, s, height);
    else flatRoof(d, s, height);
    return d.build();
  });
}

/** Side of the office tower (m) and its storeys; from `setback` on its walls stand `step` further in. */
export const TOWER = { side: 27, storeys: 22, storey: 3.8, setback: 17, step: 3 } as const;

/** A glass office tower on a square of its own, stepped back near its top. */
export function towerMeshes(): TexturedMeshData[] {
  return DETAIL.map(({ cell, relief }) => {
    const d = new Draft(cell, relief);
    const shaft = (width: number, from: number, to: number): void => {
      const h = width / 2;
      const bays = Math.round(width / 3);
      for (const [x, z] of [
        [
          [1, 0, 0],
          [0, 0, 1],
        ],
        [
          [0, 0, -1],
          [1, 0, 0],
        ],
        [
          [-1, 0, 0],
          [0, 0, -1],
        ],
        [
          [0, 0, 1],
          [-1, 0, 0],
        ],
      ] as [P3, P3][]) {
        const f: WallFrame = { o: add(scaled(z, h), x, -h), x, z };
        for (let i = from; i < to; i++)
          d.rect(
            on(f, 0, i * TOWER.storey),
            scaled(x, width),
            scaled(UP, TOWER.storey),
            i === 0 ? "shop" : "office",
            {
              uv: [0, 0, bays, 1],
            },
          );
        // Fins between the bays.
        if (relief)
          for (let b = 0; b <= bays; b++)
            d.box(
              on(f, (b * width) / bays - 0.07, from * TOWER.storey),
              scaled(x, 0.14),
              scaled(UP, (to - from) * TOWER.storey),
              scaled(z, 0.28),
              "enamel",
              { shade: 0.8 },
            );
      }
      const y = to * TOWER.storey;
      d.rect([-h, y, h], [width, 0, 0], [0, 0, -width], "gravel");
      d.box(
        [-h - 0.3, y - 0.3, h],
        [width + 0.6, 0, 0],
        [0, 1.2, 0],
        [0, 0, 0.3],
        "enamel",
        { shade: 0.85 },
        true,
      );
      d.box(
        [-h - 0.3, y - 0.3, -h - 0.3],
        [width + 0.6, 0, 0],
        [0, 1.2, 0],
        [0, 0, 0.3],
        "enamel",
        { shade: 0.85 },
        true,
      );
      for (const x of [-h - 0.3, h])
        d.box(
          [x, y - 0.3, -h],
          [0.3, 0, 0],
          [0, 1.2, 0],
          [0, 0, width],
          "enamel",
          { shade: 0.85 },
          true,
        );
    };
    shaft(TOWER.side, 0, TOWER.setback);
    shaft(TOWER.side - 2 * TOWER.step, TOWER.setback, TOWER.storeys);
    d.block([0, TOWER.storeys * TOWER.storey, 0], [9, 3.5, 9], "concrete");
    return d.build();
  });
}
