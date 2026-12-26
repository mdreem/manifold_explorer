import { seeded } from "../math/random";
import type { Mat4 } from "../math/mat4";
import { column, multiply } from "../math/mat4";
import type { Space } from "../math/space";
import { type Vec4, combine, scale, vec4 } from "../math/vec4";
import { MeshBuilder, type MeshData } from "../render/curved/mesh-data";
import { type P3, add, cross, unit } from "../render/curved/textured-mesh";
import { type Band, type Field, type Wave, field } from "./relief";

/**
 * A map of a smooth ground: chart points c, in metres, stand for its points. The flat grounds
 * have the chart (x, 0, z); on a sphere, c is the point itself on a sphere of the same size in
 * R³. Distances between near chart points are distances on the ground.
 */
export interface Chart {
  readonly space: Space;
  /** Metres per unit of the space. */
  readonly unit: number;
  /** The chart point under a point of the space. */
  at(p: Vec4): P3;
  /** The point `height` metres above c. */
  point(c: P3, height: number): Vec4;
  /** The unit vector up at the ground point c. */
  up(c: P3): Vec4;
  /** The unit tangent vector at c in the direction d of the chart, which lies across the ground. */
  along(c: P3, d: P3): Vec4;
  /** The chart's own up at c. */
  facing(c: P3): P3;
  /** The chart points of p itself and of its copies near the domain. */
  images(p: Vec4): P3[];
  waves(band: Band, count: number, rnd: () => number): Wave[];
  /** Vertices that cover one domain, in square blocks of (n + 1)² each, `cell` metres apart. */
  readonly blocks: { readonly n: number; readonly cell: number; readonly vertices: P3[] };
  /** A random point of the domain, whose area is `area` square metres. */
  random(rnd: () => number): P3;
  readonly area: number;
  /** Times the pictures of the ground repeat per metre: a multiple of 4 across a closed ground. */
  readonly repeats: number;
}

/** Floats per vertex of a look: chart point in picture widths, chart up, bareness, light. */
export const FLOATS_PER_LOOK = 8;
/** Floats per vertex of `Tufts.look`: ground normal, light, rank. */
export const FLOATS_PER_TUFT_LOOK = 6;

export interface Tufts {
  /** Position = root of the tuft, normal = the way from there to the corner (a tangent vector). */
  readonly mesh: MeshData;
  readonly look: Float32Array<ArrayBuffer>;
}

const times = (a: P3, s: number): P3 => [s * a[0], s * a[1], s * a[2]];

const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Around the middle of a house (m): level ground, and where the bumps have their full height. */
const LEVEL = 4.8;
const BUMPY = 7.5;
/** A sphere this small (m) has lower bumps, or it would not look round any more. */
const SMALL = 8;
const TUFTS_PER_M2 = 3;
const MAX_TUFTS = 16000;

/** Something that keeps the light off the ground around it. */
export interface Shadow {
  readonly at: Vec4;
  readonly radius: number;
  /** Light lost in its middle, 0 to 1. */
  readonly depth: number;
}

/** Finds the shadows that may reach a point quickly. */
export class ShadowMap {
  private readonly cells = new Map<number, { readonly c: P3; readonly shadow: Shadow }[]>();
  private readonly size: number;

  constructor(chart: Chart, shadows: readonly Shadow[]) {
    this.size = Math.max(1, ...shadows.map((s) => s.radius));
    for (const shadow of shadows)
      for (const c of chart.images(shadow.at)) {
        const key = this.key(this.cell(c[0]), this.cell(c[1]), this.cell(c[2]));
        const cell = this.cells.get(key);
        if (cell) cell.push({ c, shadow });
        else this.cells.set(key, [{ c, shadow }]);
      }
  }

  private cell(x: number): number {
    return Math.floor(x / this.size) + 1024;
  }

  private key(i: number, j: number, k: number): number {
    return (i * 2048 + j) * 2048 + k;
  }

  /** The share of light that reaches c. */
  light(c: P3): number {
    if (this.cells.size === 0) return 1;
    const [x, y, z] = [this.cell(c[0]), this.cell(c[1]), this.cell(c[2])];
    let light = 1;
    for (let i = x - 1; i <= x + 1; i++)
      for (let j = y - 1; j <= y + 1; j++)
        for (let k = z - 1; k <= z + 1; k++)
          for (const { c: at, shadow } of this.cells.get(this.key(i, j, k)) ?? [])
            light *= 1 - shadow.depth * (1 - smoothstep(0.25, 1, distance(c, at) / shadow.radius));
    return Math.max(0.35, light);
  }
}

// Not Math.hypot: it guards against overflow, which costs several times as much, and this runs for
// every vertex of the ground against every house and shadow each time the ground is rebuilt.
const distance = (a: P3, b: P3): number => {
  const [x, y, z] = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  return Math.sqrt(x * x + y * y + z * z);
};

/** Two unit directions across the ground at c, at right angles. */
function across(chart: Chart, c: P3): [P3, P3] {
  const up = chart.facing(c);
  const x = unit(cross(up, Math.abs(up[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  return [x, cross(up, x)];
}

/**
 * Bumpy ground on top of a smooth one. The bumps are far smaller than the bends of the space, so
 * walking still follows the smooth ground's geometry, and only the height is added at the end.
 */
export class Terrain {
  private readonly waves: Field;
  /** Where the grass is thin; about −2 to 2, high where it is bare. */
  private readonly thin: Field;
  private readonly houses: readonly P3[];
  private readonly bumps: number;

  /** `bumps`: height of the highest bumps (m). `houses` stand on level ground. */
  constructor(
    readonly chart: Chart,
    bumps: number,
    houses: readonly Vec4[],
  ) {
    const rnd = seeded(31);
    // The mesh has straight edges, so it needs several of them for every bump.
    const shortest = Math.max(5, 7 * chart.blocks.cell);
    const large = chart.waves([1.9 * shortest, 2.8 * shortest], 7, rnd);
    const small = chart.waves([shortest, 1.5 * shortest], 7, rnd);
    const [a, b] = [field(large), field(small)];
    this.waves = (c, gradient) => 0.85 * a(c, gradient, 0.85) + 0.5 * b(c, gradient, 0.5);
    const patches = Math.max(3.2, 4 * chart.blocks.cell);
    this.thin = field(chart.waves([patches, 3 * patches], 14, rnd));
    const size = Math.sqrt(chart.area / (4 * Math.PI));
    // Three quarters of the ground lie within 1.2 deviations; the highest bumps reach 2.5.
    this.bumps = (bumps / 2.5) * Math.min(1, size / SMALL);
    this.houses = houses.flatMap((p) => chart.images(p));
  }

  /** The nearest house and how far it is (m). */
  private nearestHouse(c: P3): { house?: P3; metres: number } {
    let house: P3 | undefined;
    let metres = Infinity;
    for (const h of this.houses) {
      const d = distance(c, h);
      if (d < metres) [house, metres] = [h, d];
    }
    return { house, metres };
  }

  /** Height (m) of the ground above the smooth one at a chart point, and there its gradient. */
  height(c: P3, gradient?: Float64Array): number {
    gradient?.fill(0);
    if (this.bumps === 0) return 0;
    const { house, metres } = this.nearestHouse(c);
    if (metres <= LEVEL) return 0;
    const share = this.bumps * smoothstep(LEVEL, BUMPY, metres);
    const waves = this.waves(c, gradient);
    if (gradient) {
      const t = (metres - LEVEL) / (BUMPY - LEVEL);
      const grows = house && t < 1 ? (this.bumps * 6 * t * (1 - t)) / (BUMPY - LEVEL) : 0;
      for (let i = 0; i < 3; i++) {
        gradient[i] *= share;
        if (house && grows) gradient[i] += (waves * grows * (c[i] - house[i])) / metres;
      }
    }
    return share * waves;
  }

  /** Height, in units of the space, of the ground under a point. */
  rise(p: Vec4): number {
    return this.height(this.chart.at(p)) / this.chart.unit;
  }

  /** Lifts a frame that stands on the smooth ground onto this one; `sink` metres into it. */
  stand(frame: Mat4, sink = 0): Mat4 {
    const rise = this.rise(column(frame, 3)) - sink / this.chart.unit;
    return multiply(frame, this.chart.space.translation(0, rise, 0));
  }

  /** The ground at c: its height, and the normal of its slope. */
  private slope(c: P3): { height: number; normal: Vec4 } {
    const { chart } = this;
    const gradient = new Float64Array(3);
    const height = this.height(c, gradient);
    let normal = chart.up(c);
    if (gradient.some((x) => x !== 0))
      for (const d of across(chart, c)) {
        const steep = gradient[0] * d[0] + gradient[1] * d[1] + gradient[2] * d[2];
        normal = combine(normal, 1, chart.along(c, d), -steep);
      }
    return { height, normal };
  }

  mesh(): MeshData {
    const { n, vertices } = this.chart.blocks;
    const b = new MeshBuilder();
    for (const c of vertices) {
      const { height, normal } = this.slope(c);
      b.vertex(this.chart.point(c, height), normal);
    }
    for (let base = 0; base < vertices.length; base += (n + 1) ** 2) b.grid(base, n, n);
    return b.build();
  }

  /** How bare the ground is: 0 for a thick meadow, 1 for earth. */
  private bareness(c: P3): number {
    // Round a house the grass is trodden down.
    const trodden = 0.75 * (1 - smoothstep(3.4, 6.2, this.nearestHouse(c).metres));
    return Math.max(0, Math.min(1, 0.22 + 0.24 * this.thin(c) + trodden));
  }

  /** How each vertex of the mesh looks (see FLOATS_PER_LOOK). */
  look(shadows: ShadowMap): Float32Array<ArrayBuffer> {
    const { chart } = this;
    const { vertices } = chart.blocks;
    const look = new Float32Array(vertices.length * FLOATS_PER_LOOK);
    vertices.forEach((c, i) => {
      const at = i * FLOATS_PER_LOOK;
      for (let k = 0; k < 3; k++) look[at + k] = c[k] * chart.repeats;
      look.set(chart.facing(c), at + 3);
      look[at + 6] = this.bareness(c);
      look[at + 7] = shadows.light(c);
    });
    return look;
  }

  /** Tufts of grass, where it is thick. */
  tufts(shadows: ShadowMap): Tufts {
    const { chart } = this;
    const rnd = seeded(32);
    const b = new MeshBuilder();
    const tuftLook: number[] = [];
    const count = Math.min(MAX_TUFTS, Math.round(chart.area * TUFTS_PER_M2));
    for (let i = 0; i < count; i++) {
      const c = chart.random(rnd);
      const [turn, wide, high, rank] = [2 * Math.PI * rnd(), rnd(), rnd(), rnd()];
      if (this.bareness(c) > 0.2 + 0.35 * rnd() || this.nearestHouse(c).metres < 4.2) continue;
      const { height: ground, normal } = this.slope(c);
      const root = chart.point(c, ground - 0.02);
      const light = shadows.light(c);
      const [x, z] = across(chart, c);
      const side = 0.2 + 0.16 * wide;
      const height = (0.14 + 0.2 * high * high) / chart.unit;
      const up = chart.up(c);
      for (let quad = 0; quad < 2; quad++) {
        const a = turn + (quad * Math.PI) / 2;
        const way = add(times(x, Math.cos(a)), z, Math.sin(a));
        const right = scale(chart.along(c, way), side / chart.unit);
        const base = b.vertexCount;
        // The picture stops short of its edges, where it would repeat: roots above the tips.
        for (const [u, v] of [
          [0, 0],
          [1, 0],
          [0, 1],
          [1, 1],
        ]) {
          b.vertex(root, combine(right, 2 * u - 1, up, v * height), u, 0.98 - 0.94 * v);
          tuftLook.push(...normal, light, rank);
        }
        b.triangle(base, base + 1, base + 2);
        b.triangle(base + 1, base + 3, base + 2);
      }
    }
    return { mesh: b.build(), look: new Float32Array(tuftLook) };
  }
}

/** Aim for vertices this far apart (m), within bounds on how many there are. */
const CELL = 0.6;
const cells = (length: number, most: number): number =>
  Math.max(24, Math.min(most, Math.ceil(length / CELL)));

/** What a closed flat ground has to say about itself to get a chart. */
export interface FlatGround {
  readonly space: Space;
  readonly unit: number;
  /** Side of the square domain (m). */
  readonly size: number;
  /** Flat coordinates (units) of a point, and the ground point there. */
  coords(p: Vec4): readonly [number, number];
  point(x: number, z: number): Vec4;
  up(ground: Vec4): Vec4;
  /** The unit tangent vector at (x, z) in the unit direction (dx, dz). */
  along(x: number, z: number, dx: number, dz: number): Vec4;
  images(p: Vec4): Vec4[];
  waves(band: Band, count: number, rnd: () => number): Wave[];
  /** Square parts of the domain that have ground (m, all the same size); by default all of it. */
  readonly parts?: readonly { readonly x: number; readonly z: number; readonly half: number }[];
}

export function flatChart(g: FlatGround): Chart {
  const { size: L, unit: R, space } = g;
  const cell = L / cells(L, 80);
  const parts = g.parts ?? [{ x: 0, z: 0, half: L / 2 }];
  const n = Math.ceil((2 * parts[0].half) / cell - 1e-9);
  const vertices: P3[] = [];
  for (const { x, z, half } of parts)
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= n; j++)
        vertices.push([x + half * ((2 * i) / n - 1), 0, z + half * ((2 * j) / n - 1)]);
  const at = (p: Vec4): P3 => {
    const [x, z] = g.coords(p);
    return [x * R, 0, z * R];
  };
  const ground = (c: P3) => g.point(c[0] / R, c[2] / R);
  return {
    space,
    unit: R,
    at,
    up: (c) => g.up(ground(c)),
    point: (c, height) => rise(space, ground(c), g.up(ground(c)), height / R),
    along: (c, d) => g.along(c[0] / R, c[2] / R, d[0], d[2]),
    facing: () => [0, 1, 0],
    images: (p) => {
      const near = 0.5 * L + 10;
      const found = new Map<string, P3>();
      for (const q of g.images(p)) {
        const c = at(q);
        if (Math.abs(c[0]) < near && Math.abs(c[2]) < near)
          found.set(c.map((x) => Math.round(100 * x)).join(), c);
      }
      return [...found.values()];
    },
    waves: (band, count, rnd) => g.waves(band, count, rnd),
    blocks: { n, cell, vertices },
    random: (rnd) => {
      const { x, z, half } = parts[Math.floor(rnd() * parts.length)];
      return [x + half * (2 * rnd() - 1), 0, z + half * (2 * rnd() - 1)];
    },
    area: parts.reduce((sum, p) => sum + (2 * p.half) ** 2, 0),
    repeats: (4 * Math.max(1, Math.round(L / 8))) / L,
  };
}

/** The point at distance h from p in the unit direction n. */
function rise(space: Space, p: Vec4, n: Vec4, h: number): Vec4 {
  if (space.curvature > 0) return combine(p, Math.cos(h), n, Math.sin(h));
  if (space.curvature < 0) return combine(p, Math.cosh(h), n, Math.sinh(h));
  return combine(p, 1, n, h);
}

/** The inner wall of the sphere of radius ρ around e_w in S³. */
export function sphereChart(
  space: Space,
  R: number,
  rho: number,
  waves: (band: Band, count: number, rnd: () => number) => Wave[],
): Chart {
  const r = R * Math.sin(rho);
  const n = cells((Math.PI / 2) * r, 72);
  const vertices: P3[] = [];
  // A cube blown up to a sphere: no poles, and cells of nearly the same size everywhere.
  for (let axis = 0; axis < 3; axis++)
    for (const side of [-1, 1])
      for (let i = 0; i <= n; i++)
        for (let j = 0; j <= n; j++) {
          const p = [0, 0, 0];
          p[axis] = side;
          p[(axis + 1) % 3] = Math.tan((Math.PI / 4) * ((2 * i) / n - 1));
          p[(axis + 2) % 3] = Math.tan((Math.PI / 4) * ((2 * j) / n - 1));
          vertices.push(times(unit(p as unknown as P3), r));
        }
  const at = (p: Vec4): P3 => times(unit([p[0], p[1], p[2]]), r);
  return {
    space,
    unit: R,
    at,
    point: (c, height) => {
      const u = unit(c);
      const s = Math.sin(rho - height / R);
      return vec4(s * u[0], s * u[1], s * u[2], Math.cos(rho - height / R));
    },
    up: (c) => {
      const u = unit(c);
      const s = -Math.cos(rho);
      return vec4(s * u[0], s * u[1], s * u[2], Math.sin(rho));
    },
    // The sphere's tangent vectors have no part along e_w.
    along: (_, d) => vec4(d[0], d[1], d[2], 0),
    facing: unit,
    images: (p) => [at(p)],
    waves,
    blocks: { n, cell: ((Math.PI / 2) * r) / n, vertices },
    random: (rnd) => {
      const z = 2 * rnd() - 1;
      const a = 2 * Math.PI * rnd();
      const s = Math.sqrt(1 - z * z);
      return [r * s * Math.cos(a), r * s * Math.sin(a), r * z];
    },
    area: 4 * Math.PI * r * r,
    repeats: 0.5,
  };
}
