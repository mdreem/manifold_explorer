import { type Vec4, dot, normalize, vec4, add } from "../../math/vec4";

/** A regular polytope inscribed in the unit S³: vertices and edges, plus a good start point. */
export interface Polytope {
  readonly vertices: Vec4[];
  readonly edges: [number, number][];
  /** Centre of one cell: a spot far from every edge, where the camera can start. */
  readonly cellCentre: Vec4;
  /** Centre of a face of that cell, to look at. */
  readonly faceCentre: Vec4;
}

const PHI = (1 + Math.sqrt(5)) / 2;

/** Pairs of vertices at the smallest angular distance: the edges of a regular polytope. */
export function nearestPairs(vertices: Vec4[]): [number, number][] {
  let best = -2;
  for (let i = 0; i < vertices.length; i++)
    for (let j = i + 1; j < vertices.length; j++) {
      const d = dot(vertices[i], vertices[j]);
      if (d < 1 - 1e-9 && d > best) best = d;
    }
  const edges: [number, number][] = [];
  for (let i = 0; i < vertices.length; i++)
    for (let j = i + 1; j < vertices.length; j++)
      if (Math.abs(dot(vertices[i], vertices[j]) - best) < 1e-6) edges.push([i, j]);
  return edges;
}

function signs(v: number[]): number[][] {
  let out: number[][] = [[]];
  for (const x of v)
    out = out.flatMap((p) =>
      x === 0
        ? [[...p, 0]]
        : [
            [...p, x],
            [...p, -x],
          ],
    );
  return out;
}

function permutations(v: number[], evenOnly: boolean): number[][] {
  const out: number[][] = [];
  const idx = [0, 1, 2, 3];
  const rec = (prefix: number[], rest: number[]): void => {
    if (rest.length === 0) {
      let inversions = 0;
      for (let a = 0; a < 4; a++)
        for (let b = a + 1; b < 4; b++) if (prefix[a] > prefix[b]) inversions++;
      if (!evenOnly || inversions % 2 === 0) out.push(prefix.map((i) => v[i]));
      return;
    }
    rest.forEach((r, k) => rec([...prefix, r], [...rest.slice(0, k), ...rest.slice(k + 1)]));
  };
  rec([], idx);
  return out;
}

function unique(points: number[][]): Vec4[] {
  const seen = new Set<string>();
  const out: Vec4[] = [];
  for (const p of points) {
    const key = p.map((x) => x.toFixed(6)).join(",");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(normalize(vec4(p[0], p[1], p[2], p[3])));
  }
  return out;
}

function centroid(points: Vec4[]): Vec4 {
  return normalize(points.reduce((a, b) => add(a, b), vec4()));
}

/** The 4-cliques of the edge graph: the tetrahedral cells of the 16-cell and 600-cell. */
export function tetrahedra(vertexCount: number, edges: [number, number][]): number[][] {
  const adj = Array.from({ length: vertexCount }, () => new Set<number>());
  for (const [a, b] of edges) {
    adj[a].add(b);
    adj[b].add(a);
  }
  const out: number[][] = [];
  for (const [a, b] of edges) {
    const [i, j] = a < b ? [a, b] : [b, a];
    const common = [...adj[i]].filter((k) => k > j && adj[j].has(k)).sort((x, y) => x - y);
    for (let x = 0; x < common.length; x++)
      for (let y = x + 1; y < common.length; y++)
        if (adj[common[x]].has(common[y])) out.push([i, j, common[x], common[y]]);
  }
  return out;
}

function build(vertices: Vec4[], cell: Vec4[], face: Vec4[]): Polytope {
  return {
    vertices,
    edges: nearestPairs(vertices),
    cellCentre: centroid(cell),
    faceCentre: centroid(face),
  };
}

/** 8-cell (tesseract): 16 vertices (±½,±½,±½,±½), 32 edges, 8 cubic cells. */
export function cell8(): Polytope {
  const v = unique(signs([0.5, 0.5, 0.5, 0.5]));
  const cell = v.filter((p) => p[3] > 0);
  return build(
    v,
    cell,
    cell.filter((p) => p[2] > 0),
  );
}

/** 16-cell: 8 vertices ±e_i, 24 edges, 16 tetrahedral cells. */
export function cell16(): Polytope {
  const v = unique(permutations([1, 0, 0, 0], false).flatMap(signs));
  const cell = [0, 1, 2, 3].map((i) => {
    const e = vec4();
    e[i] = 1;
    return e;
  });
  return build(v, cell, cell.slice(0, 3));
}

/** 24-cell: 24 vertices, permutations of (±1,±1,0,0)/√2, 96 edges, 24 octahedral cells. */
export function cell24(): Polytope {
  const v = unique(permutations([1, 1, 0, 0], false).flatMap(signs));
  const cell = v.filter((p) => p[3] > 0.5);
  return build(
    v,
    cell,
    cell.filter((p) => p[0] + p[1] + p[2] > 0.5),
  );
}

/** 600-cell vertex set: the 120 unit quaternions of the binary icosahedral group. */
export function cell600Vertices(): Vec4[] {
  return unique([
    ...permutations([1, 0, 0, 0], false).flatMap(signs),
    ...signs([0.5, 0.5, 0.5, 0.5]),
    ...permutations([PHI / 2, 0.5, 1 / (2 * PHI), 0], true).flatMap(signs),
  ]);
}

/** 600-cell: 120 vertices, 720 edges, 600 tetrahedral cells. */
export function cell600(): Polytope {
  const v = cell600Vertices();
  const edges = nearestPairs(v);
  const tet = tetrahedra(v.length, edges)[0].map((i) => v[i]);
  return { vertices: v, edges, cellCentre: centroid(tet), faceCentre: centroid(tet.slice(0, 3)) };
}

/** 120-cell: dual of the 600-cell; 600 vertices (its cell centres), 1200 edges, 120 dodecahedra. */
export function cell120(): Polytope {
  const v600 = cell600Vertices();
  const tets = tetrahedra(v600.length, nearestPairs(v600));
  const vertices = tets.map((t) => centroid(t.map((i) => v600[i])));
  // e_w is a vertex of the 600-cell, hence the centre of a dodecahedral cell of the 120-cell.
  const centre = vec4(0, 0, 0, 1);
  const cell = vertices.filter((p) => p[3] > 0.9);
  const edges = nearestPairs(vertices);
  // A face: the pentagon of cell vertices nearest to one neighbouring cell centre.
  const neighbour = v600.filter((p) => p[3] < 0.99).sort((a, b) => b[3] - a[3])[0];
  const face = [...cell].sort((a, b) => dot(b, neighbour) - dot(a, neighbour)).slice(0, 5);
  return { vertices, edges, cellCentre: centre, faceCentre: centroid(face) };
}

export const polytopes = {
  "8-cell": cell8,
  "16-cell": cell16,
  "24-cell": cell24,
  "120-cell": cell120,
  "600-cell": cell600,
} as const;
