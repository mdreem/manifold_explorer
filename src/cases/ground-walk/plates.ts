import type { Mat4 } from "../../math/mat4";
import { type Vec4, combine, scale } from "../../math/vec4";
import type { Chart } from "../../ground/terrain";
import { MeshBuilder, type MeshData } from "../../render/curved/mesh-data";
import { type P3, add, cross, unit } from "../../render/curved/textured-mesh";

/**
 * The floor of a closed flat universe, cut into square plates with gaps between them. Through the
 * gaps you see the floors above and below. A letter under each floor shows how that copy is turned
 * or mirrored, and arrows lie along the edges that are glued.
 */

/** A square part of the floor, in chart coordinates (m). */
export interface Plate {
  readonly x: number;
  readonly z: number;
  /** Half its side. */
  readonly half: number;
}

/** Colours of the edges along x and z, and of the posts that join the floors. */
export const EDGE_COLOURS = {
  x: [0.95, 0.16, 0.2],
  z: [0.12, 0.42, 0.98],
  up: [0.6, 0.6, 0.6],
} as const;

export const css = (c: readonly number[], alpha = 1): string =>
  `rgba(${c.map((x) => Math.round(255 * x)).join()},${alpha})`;

/** Plates are at least this wide (m), so that a house fits on one. */
const ROOMY = 9;

/** Plates per side of the domain, an even number. */
const platesPerSide = (L: number): number => 2 * Math.max(1, Math.floor(L / (2 * ROOMY)));

export const plateSpacing = (L: number): number => L / platesPerSide(L);

export function plates(L: number, gap: number): Plate[] {
  const n = platesPerSide(L);
  const w = L / n;
  const half = (w - Math.min(gap, 0.5 * w)) / 2;
  const at = (i: number): number => (i + 0.5) * w - L / 2;
  return Array.from({ length: n * n }, (_, i) => {
    const [x, z] = [at(i % n), at(Math.floor(i / n))];
    return { x, z, half };
  });
}

/** Whether a chart point lies on a plate, at least `margin` metres from its edge. */
export const onPlate = (all: readonly Plate[], [x, , z]: P3, margin: number): boolean =>
  all.some((p) => Math.max(Math.abs(x - p.x), Math.abs(z - p.z)) <= p.half - margin);

/** The height of the ground above the smooth floor (m). */
export type Height = (c: P3) => number;

/** Width of the kerb round a plate, how far it sticks out, and thickness of the plate (m). */
const KERB = 0.16;
const PROUD = 0.05;
const THICK = 0.25;

/** The ground inside the kerbs. It must not run under them, or it would show through. */
export const inside = (all: readonly Plate[]): Plate[] =>
  all.map((p) => ({ ...p, half: p.half - KERB }));

/**
 * The coloured trays that hold the ground of these plates: kerb, sides and underside. Those for
 * `far` copies have fewer triangles.
 */
export function trays(chart: Chart, height: Height, all: readonly Plate[], far: boolean): MeshData {
  const b = new MeshBuilder();
  const up: P3 = [0, 1, 0];
  const normal = (c: P3, d: P3): Vec4 =>
    d[1] !== 0 ? scale(chart.up(c), d[1]) : chart.along(c, d);
  for (const p of all) {
    const fine = Math.max(1, Math.ceil((2 * p.half) / chart.blocks.cell - 1e-9));
    const steps = far ? Math.ceil(fine / 2) : fine;
    for (let side = 0; side < 4; side++) {
      const [ox, oz] = [
        [1, 0],
        [0, 1],
        [-1, 0],
        [0, -1],
      ][side];
      const out: P3 = [ox, 0, oz];
      // Across the kerb: inner foot, inner edge, outer edge, lower edge.
      const strip = (from: readonly [number, number], to: readonly [number, number], n: P3) => {
        const base = b.vertexCount;
        for (let i = 0; i <= steps; i++)
          for (const [inset, lift] of [from, to]) {
            const r = p.half - inset;
            const t = r * ((2 * i) / steps - 1);
            const c: P3 = [p.x + r * ox - t * oz, 0, p.z + r * oz + t * ox];
            b.vertex(chart.point(c, height(c) + lift), normal(c, n));
          }
        b.grid(base, steps, 1);
      };
      if (!far) strip([KERB, -PROUD], [KERB, PROUD], [-ox, 0, -oz]);
      strip([KERB, PROUD], [0, PROUD], up);
      strip([0, PROUD], [0, -THICK], out);
    }
    const down: P3 = [0, -1, 0];
    const base = b.vertexCount;
    for (let i = 0; i <= steps; i++)
      for (let j = 0; j <= steps; j++) {
        const c: P3 = [
          p.x + p.half * ((2 * i) / steps - 1),
          0,
          p.z + p.half * ((2 * j) / steps - 1),
        ];
        b.vertex(chart.point(c, height(c) - THICK), normal(c, down));
      }
    b.grid(base, steps, steps);
  }
  return b.build();
}

/** Strokes of a letter F in a square of side 1 round 0: right and down, from … to. */
const LETTER = [
  [-0.24, -0.36, -0.08, 0.36],
  [-0.08, -0.36, 0.28, -0.2],
  [-0.08, -0.08, 0.16, 0.08],
] as const;

/**
 * A letter F across the underside of the domain. It has no symmetry at all, so it shows how each
 * copy is placed: turned copies have it upside down, mirrored ones back to front. It reads
 * right for someone below who faces against the chart's z (`back` 1) or along it (−1).
 */
export function letter(
  chart: Chart,
  height: Height,
  all: readonly Plate[],
  L: number,
  back: number,
  far: boolean,
): MeshData {
  const b = new MeshBuilder();
  // Far trays follow the bumps less closely, so keep farther below them.
  const drop = THICK + (far ? 0.12 : 0.04);
  for (const [r0, d0, r1, d1] of LETTER) {
    // Looking up and ahead, what is nearer to you is higher in the picture.
    const [z0, z1] = [-back * d0 * L, -back * d1 * L].sort((a, b) => a - b);
    for (const p of all) {
      const from = [Math.max(r0 * L, p.x - p.half), Math.max(z0, p.z - p.half)];
      const to = [Math.min(r1 * L, p.x + p.half), Math.min(z1, p.z + p.half)];
      const [w, l] = [to[0] - from[0], to[1] - from[1]];
      if (w <= 0 || l <= 0) continue;
      const [m, n] = [w, l].map((s) => Math.ceil(s / chart.blocks.cell / (far ? 2 : 1)));
      const base = b.vertexCount;
      for (let i = 0; i <= m; i++)
        for (let j = 0; j <= n; j++) {
          const c: P3 = [from[0] + (w * i) / m, 0, from[1] + (l * j) / n];
          b.vertex(chart.point(c, height(c) - drop), scale(chart.up(c), -1));
        }
      b.grid(base, m, n);
    }
  }
  return b.build();
}

/** Tiles of a smooth floor on these plates, every other one. */
export function tiles(chart: Chart, all: readonly Plate[], parity: number): MeshData {
  const b = new MeshBuilder();
  const between = 0.03;
  for (const p of all) {
    const r = p.half - KERB;
    const n = Math.max(2, Math.round(r));
    const t = (2 * r) / n;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        if ((i + j) % 2 !== parity) continue;
        const base = b.vertexCount;
        // Cut up, because depth is interpolated between vertices and the tray is close below.
        const cuts = 4;
        const along = (from: number, k: number): number =>
          from * t + between + ((t - 2 * between) * k) / cuts;
        for (let u = 0; u <= cuts; u++)
          for (let v = 0; v <= cuts; v++) {
            const c: P3 = [p.x - r + along(i, u), 0, p.z - r + along(j, v)];
            b.vertex(chart.point(c, 0), chart.up(c));
          }
        b.grid(base, cuts, cuts);
      }
  }
  return b.build();
}

/** A straight round bar from a to b, of radius ra there and rb here; chart points with heights. */
function bar(
  b: MeshBuilder,
  chart: Chart,
  a: P3,
  z: P3,
  ra: number,
  rb: number,
  sides: number,
): void {
  const d = unit([z[0] - a[0], z[1] - a[1], z[2] - a[2]]);
  const e = unit(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
  const f = cross(d, e);
  const base = b.vertexCount;
  for (const [c, r] of [
    [a, ra],
    [z, rb],
  ] as const)
    for (let i = 0; i <= sides; i++) {
      const t = (2 * Math.PI * i) / sides;
      const n = add(add([0, 0, 0], e, Math.cos(t)), f, Math.sin(t));
      const q = add(c, n, r);
      const foot: P3 = [q[0], 0, q[2]];
      b.vertex(
        chart.point(foot, q[1]),
        combine(chart.along(foot, [n[0], 0, n[2]]), 1, chart.up(foot), n[1]),
      );
    }
  b.grid(base, 1, sides);
}

const ROD = 0.05;
const HEAD = { radius: 0.24, length: 0.7 };

/**
 * A glued edge of the domain, once: along x with single arrow heads, along z with double ones,
 * or a post up to the next floor. The gluings carry it to the edges of the neighbours, so where
 * they turn or mirror a copy, the arrows there point the other way.
 */
export function edge(
  chart: Chart,
  height: Height,
  L: number,
  way: "x" | "z" | "up",
  far: boolean,
): MeshData {
  const b = new MeshBuilder();
  const h = -L / 2;
  const at = (s: number): P3 => {
    if (way === "up") return [h, height([h, 0, h]) + s, h];
    const c: P3 = way === "x" ? [h + s, 0, h] : [h, 0, h + s];
    return [c[0], height(c), c[2]];
  };
  // Depth is interpolated between vertices, so nothing near may have long edges.
  const steps = Math.ceil(far ? L / 4 : L);
  for (let i = 0; i < steps; i++)
    bar(b, chart, at((L * i) / steps), at((L * (i + 1)) / steps), ROD, ROD, far ? 3 : 6);
  const arrows = way === "up" ? 1 : Math.max(2, Math.round(L / 4));
  const heads = way === "z" ? [-0.8 * HEAD.length, 0.2 * HEAD.length] : [-HEAD.length / 2];
  for (let i = 0; i < arrows; i++)
    for (const from of heads) {
      const s = (L * (i + 0.5)) / arrows + from;
      bar(b, chart, at(s), at(s + HEAD.length), HEAD.radius, 0, far ? 4 : 8);
      if (!far) bar(b, chart, at(s), at(s + 0.01), 0, HEAD.radius, 8);
    }
  return b.build();
}

/** Draws the domain as a polygon with glued edges: equal arrows are the same edge. */
export function drawPolygon(
  ctx: CanvasRenderingContext2D,
  all: readonly Plate[],
  colour: readonly number[],
  L: number,
  mirrored: boolean,
  toScreen: (c: [number, number]) => [number, number],
): void {
  for (const p of all) {
    const [ax, ay] = toScreen([p.x - p.half, p.z - p.half]);
    const [bx, by] = toScreen([p.x + p.half, p.z + p.half]);
    ctx.fillStyle = css(colour, 0.35);
    ctx.fillRect(Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay));
  }
  const h = L / 2;
  const line = (a: [number, number], b: [number, number], colour: readonly number[], n: number) => {
    const [ax, ay] = toScreen(a);
    const [bx, by] = toScreen(b);
    const l = Math.hypot(bx - ax, by - ay);
    const [dx, dy] = [(bx - ax) / l, (by - ay) / l];
    ctx.strokeStyle = ctx.fillStyle = css(colour);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
    for (let i = 0; i < n; i++) {
      const s = l / 2 + 9 * (i - (n - 1) / 2) + 5;
      const [x, y] = [ax + s * dx, ay + s * dy];
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 10 * dx - 6 * dy, y - 10 * dy + 6 * dx);
      ctx.lineTo(x - 10 * dx + 6 * dy, y - 10 * dy - 6 * dx);
      ctx.fill();
    }
    ctx.lineWidth = 1;
  };
  const end = mirrored ? -h : h;
  line([-h, -h], [h, -h], EDGE_COLOURS.x, 1);
  line([-end, h], [end, h], EDGE_COLOURS.x, 1);
  line([-h, -h], [-h, h], EDGE_COLOURS.z, 2);
  line([h, -h], [h, h], EDGE_COLOURS.z, 2);
}

/** The middle of a plate as a frame, for `base` the floor's frame at the chart's middle. */
export const plateFrame = (base: Mat4, chart: Chart, p: Plate): Mat4 => {
  const f = base.slice();
  f.set(chart.point([p.x, 0, p.z], 0), 12);
  return f;
};
