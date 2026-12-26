import { type P3, type TexturedMeshData, add, cross, unit } from "../render/curved/textured-mesh";
import { Draft } from "./draft";
import { type CityLayer, cityLayer } from "./layers";

/**
 * Cars, vans and buses, lofted: a cross-section swept along the length, whose measures change
 * from station to station. They stand on the origin and drive towards −z.
 */

/** Measures of the cross-section at one place along the car (m). */
interface Station {
  readonly z: number;
  /** Half the width at the belt line. */
  readonly half: number;
  /** Heights of the underside, the belt line and the roof (equal to the belt: no cabin here). */
  readonly under: number;
  readonly belt: number;
  readonly roof: number;
  /** A pillar of the body colour starts here and ends at the next station. */
  readonly pillar?: boolean;
}

export interface VehicleStyle {
  readonly stations: readonly Station[];
  readonly axles: readonly number[];
  readonly wheel: number;
  /** Half the roof's width as a share of the belt's. */
  readonly taper: number;
}

const s = (
  z: number,
  half: number,
  under: number,
  belt: number,
  roof = belt,
  pillar = false,
): Station => ({ z, half, under, belt, roof, pillar });

export const VEHICLES = {
  saloon: {
    stations: [
      s(-2.2, 0.62, 0.36, 0.6),
      s(-2.12, 0.78, 0.24, 0.7),
      s(-1.85, 0.87, 0.2, 0.78),
      s(-1.35, 0.9, 0.2, 0.86),
      s(-0.95, 0.9, 0.2, 0.92),
      s(-0.3, 0.9, 0.2, 0.95, 1.38),
      s(-0.05, 0.9, 0.2, 0.95, 1.44),
      s(0.42, 0.9, 0.2, 0.95, 1.45, true),
      s(0.52, 0.9, 0.2, 0.95, 1.45),
      s(1, 0.9, 0.2, 0.96, 1.38, true),
      s(1.55, 0.89, 0.2, 0.98),
      s(1.95, 0.86, 0.22, 0.96),
      s(2.2, 0.76, 0.26, 0.9),
      s(2.28, 0.68, 0.36, 0.78),
    ],
    axles: [-1.35, 1.35],
    wheel: 0.33,
    taper: 0.74,
  },
  hatchback: {
    stations: [
      s(-1.95, 0.62, 0.36, 0.64),
      s(-1.86, 0.78, 0.24, 0.76),
      s(-1.5, 0.86, 0.2, 0.88),
      s(-1.05, 0.88, 0.2, 0.96),
      s(-0.4, 0.88, 0.2, 0.98, 1.44),
      s(-0.1, 0.88, 0.2, 0.98, 1.52),
      s(0.4, 0.88, 0.2, 0.98, 1.54, true),
      s(0.5, 0.88, 0.2, 0.98, 1.54),
      s(1.1, 0.88, 0.2, 1, 1.51, true),
      s(1.62, 0.86, 0.22, 1.02, 1.42),
      s(1.9, 0.8, 0.26, 0.98),
      s(1.96, 0.7, 0.34, 0.86),
    ],
    axles: [-1.25, 1.25],
    wheel: 0.32,
    taper: 0.8,
  },
  van: {
    stations: [
      s(-2.5, 0.7, 0.4, 0.75),
      s(-2.4, 0.88, 0.28, 0.95),
      s(-1.95, 0.96, 0.25, 1.15),
      s(-1.3, 0.98, 0.25, 1.2, 1.9),
      s(-1, 0.98, 0.25, 1.2, 2.05),
      s(-0.55, 0.98, 0.25, 1.2, 2.1, true),
      s(1.2, 0.98, 0.25, 1.2, 2.1, true),
      s(2.45, 0.97, 0.27, 1.2, 2.06, true),
      s(2.5, 0.92, 0.3, 1.2, 1.98),
    ],
    axles: [-1.65, 1.6],
    wheel: 0.36,
    taper: 0.92,
  },
  bus: {
    stations: [
      s(-5.75, 1.12, 0.4, 1.05, 2.85),
      s(-5.6, 1.24, 0.32, 1.02, 2.98),
      s(-5.2, 1.25, 0.3, 1, 3.02, true),
      ...[-5, -3.4, -1.8, -0.2, 1.4, 3, 4.6].flatMap((z) => [
        s(z, 1.25, 0.3, 1, 3.02),
        s(z + 1.45, 1.25, 0.3, 1, 3.02, true),
      ]),
      s(5.7, 1.22, 0.34, 1.05, 2.95),
    ],
    axles: [-3.6, 3.2],
    wheel: 0.48,
    taper: 0.96,
  },
} as const satisfies Record<string, VehicleStyle>;

/** The right half of a cross-section, from the sill up to the middle of the roof. */
function section(p: Station, taper: number): P3[] {
  const cabin = p.roof - p.belt;
  const low = p.under + 0.45 * (p.belt - p.under);
  const top = cabin > 0.05 ? p.half * (1 - (1 - taper) * Math.min(1, cabin / 0.4)) : 0.9 * p.half;
  const crown = p.roof + (cabin > 0.05 ? 0.03 : 0.035);
  return [
    [0.9 * p.half, p.under, p.z],
    [p.half, low, p.z],
    [0.985 * p.half, p.belt - 0.08, p.z],
    [0.94 * p.half, p.belt, p.z],
    [top, p.roof - 0.04 * Math.min(1, cabin / 0.2), p.z],
    [0.86 * top, p.roof + 0.012, p.z],
    [0.45 * top, crown, p.z],
    [0, crown + 0.006, p.z],
  ];
}

export function vehicleMeshes(v: VehicleStyle): TexturedMeshData[] {
  return [
    { sides: 20, cell: 0.7 },
    { sides: 8, cell: 3 },
  ].map(({ sides, cell }) => {
    const d = new Draft(cell, sides > 10);
    body(d, v);
    for (const z of v.axles)
      for (const side of [-1, 1]) {
        const x = side * (Math.max(...v.stations.map((p) => p.half)) + 0.012);
        disc(d, [x - side * 0.004, v.wheel, z], v.wheel * 1.17, side, sides, "iron", 0.35);
        disc(d, [x + side * 0.02, v.wheel, z], v.wheel, side, sides, "wheel", 1, true);
        tread(d, [x + side * 0.02, v.wheel, z], v.wheel, side, sides);
      }
    lights(d, v);
    // Under the car hardly any light of the sky gets to the road, which itself stands still. It
    // stays within the outline, for the shadow of the sun is cast (sun-shadows.ts).
    const [front, back] = [v.stations[0].z, v.stations[v.stations.length - 1].z].map(
      (z) => 0.93 * z,
    );
    const h = 0.85 * v.stations[Math.floor(v.stations.length / 2)].half;
    d.rect([-h, 0.03, back], [2 * h, 0, 0], [0, 0, front - back], "asphalt", { shade: 0.22 });
    return d.build();
  });
}

function body(d: Draft, v: VehicleStyle): void {
  const half = v.stations.map((p) => section(p, v.taper));
  const width = half[0].length;
  // Right half, then the left one mirrored: 0 … width−1 … 2·width−2.
  const rings = half.map((r) => [
    ...r,
    ...r
      .slice(0, -1)
      .reverse()
      .map(([x, y, z]): P3 => [-x, y, z]),
  ]);
  const count = rings[0].length;
  const clamp = (i: number, n: number): number => Math.max(0, Math.min(n - 1, i));
  const normal = (i: number, j: number): P3 => {
    const along = add(
      rings[clamp(i + 1, rings.length)][j],
      rings[clamp(i - 1, rings.length)][j],
      -1,
    );
    const round = add(rings[i][clamp(j + 1, count)], rings[i][clamp(j - 1, count)], -1);
    return unit(cross(along, round).map((x) => -x) as unknown as P3);
  };
  for (let i = 0; i + 1 < rings.length; i++) {
    const [a, b] = [v.stations[i], v.stations[i + 1]];
    const cabin = [a, b].map((p) => p.roof - p.belt > 0.05);
    for (let j = 0; j + 1 < count; j++) {
      const strip = j < width - 1 ? j : count - 2 - j;
      const sideGlass = strip === 3 && (cabin[0] || cabin[1]) && !a.pillar;
      const screen = strip > 3 && Math.abs(a.roof - b.roof) > 0.2;
      const glass = sideGlass || screen;
      const name: CityLayer = glass ? "darkGlass" : "enamel";
      const ids = [
        [i, j],
        [i + 1, j],
        [i + 1, j + 1],
        [i, j + 1],
      ].map(([r, k]) => {
        const p = rings[r][k];
        return d.b.vertex(p, normal(r, k), p[2] / 2, 1 - Math.min(1, p[1] / 1.6), {
          layer: cityLayer(name),
          tint: glass ? 0 : 1,
          shade: strip === 0 ? 0.55 : glass ? 1 : 0.95,
        });
      });
      d.b.triangle(ids[0], ids[1], ids[2]);
      d.b.triangle(ids[0], ids[2], ids[3]);
    }
  }
  // Close the ends with fans. A bus has its windscreen here.
  for (const [i, dir] of [
    [0, -1],
    [rings.length - 1, 1],
  ]) {
    const ring = rings[i];
    const p = v.stations[i];
    const tall = p.roof - p.belt > 0.5;
    const n: P3 = [0, 0, dir];
    const row = (y0: number, y1: number, name: CityLayer, tint: number): void => {
      const w = 0.94 * p.half;
      d.rect([-dir * -w, y0, p.z + dir * 0.004], [-dir * 2 * w, 0, 0], [0, y1 - y0, 0], name, {
        tint,
        uv: [0, 0, 1, 1],
      });
    };
    if (tall) {
      row(p.under, p.belt + 0.1, "enamel", 1);
      row(p.belt + 0.1, p.roof - 0.35, "darkGlass", 0);
      row(p.roof - 0.35, p.roof, "enamel", 1);
      continue;
    }
    const surface = { layer: cityLayer("enamel"), tint: 1, shade: 0.85 };
    const middle = d.b.vertex([0, (p.under + p.belt) / 2, p.z], n, 0, 0.5, surface);
    const ids = ring.map((q) => d.b.vertex(q, n, 0, 0.5, surface));
    for (let j = 0; j + 1 < ids.length; j++) d.b.triangle(middle, ids[j], ids[j + 1]);
    d.b.triangle(middle, ids[ids.length - 1], ids[0]);
  }
}

function disc(
  d: Draft,
  [x, y, z]: P3,
  r: number,
  side: number,
  sides: number,
  name: CityLayer,
  shade = 1,
  turns = false,
): void {
  const n: P3 = [side, 0, 0];
  const at = { layer: cityLayer(name), shade };
  const on = turns ? { wheel: true as const, root: [x, y, z] as P3 } : undefined;
  const middle = d.b.vertex([x, y, z], n, 0.5, 0.5, at, on);
  const rim = Array.from({ length: sides + 1 }, (_, i) => {
    const a = (2 * Math.PI * i) / sides;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    return d.b.vertex([x, y + r * s, z + r * c], n, 0.5 + 0.49 * c, 0.5 - 0.49 * s, at, on);
  });
  for (let i = 0; i < sides; i++) d.b.triangle(middle, rim[i], rim[i + 1]);
}

function tread(d: Draft, [x, y, z]: P3, r: number, side: number, sides: number): void {
  const at = { layer: cityLayer("iron"), shade: 0.6 };
  const on = { wheel: true as const, root: [x, y, z] as P3 };
  const ring = (dx: number): number[] =>
    Array.from({ length: sides + 1 }, (_, i) => {
      const a = (2 * Math.PI * i) / sides;
      const n: P3 = [0, Math.sin(a), Math.cos(a)];
      return d.b.vertex([x - side * dx, y + r * n[1], z + r * n[2]], n, 0, 0, at, on);
    });
  const [outer, inner] = [ring(0), ring(0.24)];
  for (let i = 0; i < sides; i++) {
    d.b.triangle(outer[i], inner[i], inner[i + 1]);
    d.b.triangle(outer[i], inner[i + 1], outer[i + 1]);
  }
}

function lights(d: Draft, v: VehicleStyle): void {
  const [front, back] = [v.stations[0], v.stations[v.stations.length - 1]];
  const place = (
    p: Station,
    dir: number,
    y: number,
    name: CityLayer,
    w: number,
    h: number,
  ): void => {
    for (const side of [-1, 1])
      d.block(
        [side * (p.half - w / 2 - 0.02), y, p.z + dir * 0.02],
        [w, h, 0.09],
        name,
        name === "enamel" ? { shade: 1 } : {},
      );
  };
  const tall = front.roof - front.belt > 0.5;
  place(front, -1, front.belt - (tall ? 0.35 : 0.17), "enamel", 0.26, 0.13);
  place(back, 1, back.belt - 0.24, "tailLight", 0.24, 0.15);
  // Number plates.
  d.block([0, front.under + 0.08, front.z - 0.02], [0.5, 0.11, 0.04], "enamel");
  d.block([0, back.under + 0.1, back.z + 0.02], [0.5, 0.11, 0.04], "enamel");
}
