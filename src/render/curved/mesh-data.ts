import { type Vec4, combine, length, normalize, orthogonalize, vec4 } from "../../math/vec4";
import { cross3 } from "../../math/vec4";
import { type Mat4, transformVec } from "../../math/mat4";
import type { Space } from "../../math/space";

/**
 * Meshes that live on S³: every vertex is a unit 4-vector, with a unit tangent normal and a
 * uv pair. Layout per vertex: position (4), normal (4), uv (2) = 10 floats, 40 bytes.
 * Triangles between vertices are drawn as geodesic triangles by the projective rasterizer.
 */
export const FLOATS_PER_VERTEX = 10;

export interface MeshData {
  readonly vertices: Float32Array;
  readonly indices: Uint32Array;
}

export class MeshBuilder {
  private v: number[] = [];
  private i: number[] = [];

  get vertexCount(): number {
    return this.v.length / FLOATS_PER_VERTEX;
  }

  vertex(p: Vec4, n: Vec4, u = 0, w = 0): number {
    this.v.push(p[0], p[1], p[2], p[3], n[0], n[1], n[2], n[3], u, w);
    return this.vertexCount - 1;
  }

  triangle(a: number, b: number, c: number): void {
    this.i.push(a, b, c);
  }

  /** A (rows+1)×(cols+1) vertex grid already added starting at `base`, as triangles. */
  grid(base: number, rows: number, cols: number): void {
    const stride = cols + 1;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = base + r * stride + c;
        this.triangle(a, a + 1, a + stride);
        this.triangle(a + 1, a + stride + 1, a + stride);
      }
    }
  }

  build(): MeshData {
    return { vertices: new Float32Array(this.v), indices: new Uint32Array(this.i) };
  }
}

/**
 * A tube of geodesic radius r around the great-circle arc from the origin e_w towards e_x,
 * of angular length `arc`. The plane orthogonal to that great circle is the fixed (e_y, e_z)
 * plane, so the tube is exact: p = cos r·γ(t) + sin r·(cos φ·e_y + sin φ·e_z).
 * Instanced with a matrix whose columns are (tangent, e1, e2, start point).
 */
export function arcTube(arc: number, radius: number, segments: number, sides: number): MeshData {
  const b = new MeshBuilder();
  const cr = Math.cos(radius);
  const sr = Math.sin(radius);
  for (let s = 0; s <= segments; s++) {
    const t = (arc * s) / segments;
    const g = vec4(Math.sin(t), 0, 0, Math.cos(t));
    for (let k = 0; k <= sides; k++) {
      const phi = (2 * Math.PI * k) / sides;
      const d = vec4(0, Math.cos(phi), Math.sin(phi), 0);
      b.vertex(combine(g, cr, d, sr), combine(g, -sr, d, cr), s / segments, k / sides);
    }
  }
  b.grid(0, segments, sides);
  return b.build();
}

/** Geodesic sphere of radius r around the origin e_w. */
export function sphere(radius: number, rings: number, segments: number): MeshData {
  const b = new MeshBuilder();
  const cr = Math.cos(radius);
  const sr = Math.sin(radius);
  for (let i = 0; i <= rings; i++) {
    const th = (Math.PI * i) / rings;
    for (let j = 0; j <= segments; j++) {
      const ph = (2 * Math.PI * j) / segments;
      const u = vec4(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph), 0);
      const o = vec4(0, 0, 0, 1);
      b.vertex(combine(o, cr, u, sr), combine(o, -sr, u, cr), j / segments, i / rings);
    }
  }
  b.grid(0, rings, segments);
  return b.build();
}

/**
 * Tube of geodesic radius r around an arbitrary closed or open curve given by samples.
 * The normal frame is carried along by projection (a discrete parallel transport).
 */
export function curveTube(
  points: Vec4[],
  closed: boolean,
  radius: number,
  sides: number,
): MeshData {
  const n = points.length;
  const b = new MeshBuilder();
  const cr = Math.cos(radius);
  const sr = Math.sin(radius);
  let e1: Vec4 | undefined;
  const count = closed ? n + 1 : n;
  for (let s = 0; s < count; s++) {
    const p = normalize(points[s % n]);
    const next = points[closed ? (s + 1) % n : Math.min(s + 1, n - 1)];
    const prev = points[closed ? (s - 1 + n) % n : Math.max(s - 1, 0)];
    const t = normalize(orthogonalize(combine(next, 1, prev, -1), p));
    let cand = e1 ?? vec4(0.31, 0.53, 0.71, 0.37);
    cand = orthogonalize(orthogonalize(cand, p, t), p, t);
    if (length(cand) < 1e-6) cand = orthogonalize(vec4(0.7, -0.2, 0.1, 0.6), p, t);
    e1 = normalize(cand);
    const e2 = normalize(cross3(p, t, e1));
    for (let k = 0; k <= sides; k++) {
      const phi = (2 * Math.PI * k) / sides;
      const d = combine(e1, Math.cos(phi), e2, Math.sin(phi));
      b.vertex(combine(p, cr, d, sr), combine(p, -sr, d, cr), s / (count - 1), k / sides);
    }
  }
  b.grid(0, count - 1, sides);
  return b.build();
}

/**
 * The torus {|(x, y)| = cos α, |(z, w)| = sin α}; α = π/4 is the flat Clifford torus, which
 * splits S³ into two congruent solid tori. uv runs once around each circle.
 */
export function torus(alpha: number, rows: number, cols: number): MeshData {
  const b = new MeshBuilder();
  const ca = Math.cos(alpha);
  const sa = Math.sin(alpha);
  for (let i = 0; i <= rows; i++) {
    const u = (2 * Math.PI * i) / rows;
    for (let j = 0; j <= cols; j++) {
      const v = (2 * Math.PI * j) / cols;
      const p = vec4(ca * Math.cos(u), ca * Math.sin(u), sa * Math.cos(v), sa * Math.sin(v));
      const nrm = vec4(sa * Math.cos(u), sa * Math.sin(u), -ca * Math.cos(v), -ca * Math.sin(v));
      b.vertex(p, nrm, i / rows, j / cols);
    }
  }
  b.grid(0, rows, cols);
  return b.build();
}

/**
 * Maps a small Euclidean mesh (positions in R³ around 0) onto S³ around the origin with the
 * exponential map. Fine for objects much smaller than the radius (ships, rocks).
 */
export function fromEuclidean(
  positions: readonly number[],
  normals: readonly number[],
  indices: readonly number[],
): MeshData {
  const b = new MeshBuilder();
  for (let k = 0; k < positions.length / 3; k++) {
    const x = positions[3 * k],
      y = positions[3 * k + 1],
      z = positions[3 * k + 2];
    const r = Math.hypot(x, y, z);
    const p =
      r < 1e-12
        ? vec4(0, 0, 0, 1)
        : vec4((Math.sin(r) * x) / r, (Math.sin(r) * y) / r, (Math.sin(r) * z) / r, Math.cos(r));
    const n0 = vec4(normals[3 * k], normals[3 * k + 1], normals[3 * k + 2], 0);
    b.vertex(p, normalize(orthogonalize(n0, p)));
  }
  for (let k = 0; k < indices.length; k += 3)
    b.triangle(indices[k], indices[k + 1], indices[k + 2]);
  return b.build();
}

/** Icosphere-like rock of size `size` (angle), jittered by a seeded random function. */
export function rock(size: number, rnd: () => number, space?: Space): MeshData {
  // Icosahedron, subdivided once, vertices pushed in/out.
  const t = (1 + Math.sqrt(5)) / 2;
  let verts: number[][] = [
    [-1, t, 0],
    [1, t, 0],
    [-1, -t, 0],
    [1, -t, 0],
    [0, -1, t],
    [0, 1, t],
    [0, -1, -t],
    [0, 1, -t],
    [t, 0, -1],
    [t, 0, 1],
    [-t, 0, -1],
    [-t, 0, 1],
  ];
  let faces = [
    [0, 11, 5],
    [0, 5, 1],
    [0, 1, 7],
    [0, 7, 10],
    [0, 10, 11],
    [1, 5, 9],
    [5, 11, 4],
    [11, 10, 2],
    [10, 7, 6],
    [7, 1, 8],
    [3, 9, 4],
    [3, 4, 2],
    [3, 2, 6],
    [3, 6, 8],
    [3, 8, 9],
    [4, 9, 5],
    [2, 4, 11],
    [6, 2, 10],
    [8, 6, 7],
    [9, 8, 1],
  ];
  const mid = new Map<string, number>();
  const midpoint = (a: number, c: number): number => {
    const key = a < c ? `${a},${c}` : `${c},${a}`;
    let m = mid.get(key);
    if (m === undefined) {
      verts.push([0, 1, 2].map((i) => (verts[a][i] + verts[c][i]) / 2));
      m = verts.length - 1;
      mid.set(key, m);
    }
    return m;
  };
  const next: number[][] = [];
  for (const [a, b2, c] of faces) {
    const ab = midpoint(a, b2),
      bc = midpoint(b2, c),
      ca = midpoint(c, a);
    next.push([a, ab, ca], [b2, bc, ab], [c, ca, bc], [ab, bc, ca]);
  }
  faces = next;
  verts = verts.map((v) => {
    const l = Math.hypot(v[0], v[1], v[2]);
    const s = (size * (0.75 + 0.5 * rnd())) / l;
    return [v[0] * s, v[1] * s * 0.8, v[2] * s];
  });
  // Flat shading: unshared vertices with face normals.
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  for (const f of faces) {
    const [a, b2, c] = f.map((i) => verts[i]);
    const u = [b2[0] - a[0], b2[1] - a[1], b2[2] - a[2]];
    const w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const nn = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const l = Math.hypot(nn[0], nn[1], nn[2]) || 1;
    for (const v of [a, b2, c]) {
      pos.push(...v);
      nor.push(nn[0] / l, nn[1] / l, nn[2] / l);
      idx.push(idx.length);
    }
  }
  return space ? fromEuclideanIn(space, pos, nor, idx) : fromEuclidean(pos, nor, idx);
}

/** Small dart-shaped ship pointing along −z, `size` long (angle). */
export function ship(size: number): MeshData {
  const s = size;
  const nose = [0, 0, -0.6 * s];
  const tail = [
    [0, 0.12 * s, 0.4 * s],
    [0.35 * s, -0.08 * s, 0.4 * s],
    [-0.35 * s, -0.08 * s, 0.4 * s],
  ];
  const faces = [
    [nose, tail[0], tail[1]],
    [nose, tail[2], tail[0]],
    [nose, tail[1], tail[2]],
    [tail[0], tail[2], tail[1]],
  ];
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  for (const [a, b2, c] of faces) {
    const u = [b2[0] - a[0], b2[1] - a[1], b2[2] - a[2]];
    const w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const nn = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const l = Math.hypot(nn[0], nn[1], nn[2]) || 1;
    for (const v of [a, b2, c]) {
      pos.push(...v);
      nor.push(nn[0] / l, nn[1] / l, nn[2] / l);
      idx.push(idx.length);
    }
  }
  return fromEuclidean(pos, nor, idx);
}

/**
 * `fromEuclidean` for any of the three spaces: each vertex x goes to exp(x) at the origin, so
 * distances from the origin and angles there are kept. Fine for objects much smaller than the
 * curvature radius.
 */
export function fromEuclideanIn(
  space: Space,
  positions: ArrayLike<number>,
  normals: ArrayLike<number>,
  indices: ArrayLike<number>,
): MeshData {
  const b = new MeshBuilder();
  for (let k = 0; k < positions.length / 3; k++) {
    const p = space.exp(positions[3 * k], positions[3 * k + 1], positions[3 * k + 2]);
    const n = vec4(normals[3 * k], normals[3 * k + 1], normals[3 * k + 2], 0);
    b.vertex(p, space.normalAt(p, n));
  }
  for (let k = 0; k < indices.length; k += 3)
    b.triangle(indices[k], indices[k + 1], indices[k + 2]);
  return b.build();
}

/**
 * The tube of radius r around the geodesic segment from the origin along +x, of length `len`,
 * in any of the three spaces: the ring of points at distance r from the origin in the (y, z)
 * plane, slid along the geodesic by the translation T_x(t). Exact, because T_x is an isometry
 * that keeps the geodesic and moves the ring to the points at distance r from γ(t).
 */
export function geodesicTube(
  space: Space,
  len: number,
  radius: number,
  segments: number,
  sides: number,
): MeshData {
  const b = new MeshBuilder();
  for (let s = 0; s <= segments; s++) {
    const T = space.translation((len * s) / segments, 0, 0);
    for (let k = 0; k <= sides; k++) {
      const phi = (2 * Math.PI * k) / sides;
      const dy = Math.cos(phi),
        dz = Math.sin(phi);
      const p0 = space.exp(0, radius * dy, radius * dz);
      const p = transformVec(T, p0);
      const n = transformVec(T, space.normalAt(p0, vec4(0, dy, dz, 0)));
      b.vertex(p, n, s / segments, k / sides);
    }
  }
  b.grid(0, segments, sides);
  return b.build();
}

/** Several meshes as one, each moved by its own isometry. */
export function joined(parts: readonly { mesh: MeshData; model: Mat4 }[]): MeshData {
  const b = new MeshBuilder();
  for (const { mesh, model } of parts) {
    const base = b.vertexCount;
    const v = mesh.vertices;
    for (let i = 0; i < v.length; i += FLOATS_PER_VERTEX)
      b.vertex(
        transformVec(model, vec4(v[i], v[i + 1], v[i + 2], v[i + 3])),
        transformVec(model, vec4(v[i + 4], v[i + 5], v[i + 6], v[i + 7])),
        v[i + 8],
        v[i + 9],
      );
    for (let i = 0; i < mesh.indices.length; i += 3)
      b.triangle(base + mesh.indices[i], base + mesh.indices[i + 1], base + mesh.indices[i + 2]);
  }
  return b.build();
}

/** Geodesic sphere of radius r around the origin, in any of the three spaces. */
export function ball(space: Space, radius: number, rings: number, segments: number): MeshData {
  const b = new MeshBuilder();
  for (let i = 0; i <= rings; i++) {
    const th = (Math.PI * i) / rings;
    for (let j = 0; j <= segments; j++) {
      const ph = (2 * Math.PI * j) / segments;
      const d = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
      const p = space.exp(radius * d[0], radius * d[1], radius * d[2]);
      b.vertex(p, space.normalAt(p, vec4(d[0], d[1], d[2], 0)), j / segments, i / rings);
    }
  }
  b.grid(0, rings, segments);
  return b.build();
}
