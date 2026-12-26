import { type Mat4, multiply, transformVec } from "../../math/mat4";
import { type ScaledSpace, type Space, rotationTowards } from "../../math/space";
import { vec4 } from "../../math/vec4";
import {
  FLOATS_PER_VERTEX,
  MeshBuilder,
  type MeshData,
  ball,
  geodesicTube,
} from "../../render/curved/mesh-data";

/** Grid spacing (m) and cells each way from the centre. */
export const SPACING = 2;
export const CELLS = 3;
/** In S³ the grid stops at this part of the way to the centre's antipode. */
const MOST_OF_SPHERE = 0.92;

/** The grid of balls and rods as it lies in one space. */
export interface Grid {
  /** The isometry from the origin to each ball, and which ball is the centre. */
  readonly places: readonly Mat4[];
  readonly centre: number;
  readonly ball: MeshData;
  /** The rods along each of the three axes, as one mesh in world coordinates. */
  readonly rods: readonly MeshData[];
}

/** Copies a mesh into a builder, moved by the isometry m (positions and normals alike). */
function appendMoved(b: MeshBuilder, mesh: MeshData, m: Mat4): void {
  const v = mesh.vertices;
  const base = b.vertexCount;
  for (let k = 0; k < v.length; k += FLOATS_PER_VERTEX) {
    const p = transformVec(m, vec4(v[k], v[k + 1], v[k + 2], v[k + 3]));
    const n = transformVec(m, vec4(v[k + 4], v[k + 5], v[k + 6], v[k + 7]));
    b.vertex(p, n, v[k + 8], v[k + 9]);
  }
  for (let k = 0; k < mesh.indices.length; k += 3) {
    b.triangle(base + mesh.indices[k], base + mesh.indices[k + 1], base + mesh.indices[k + 2]);
  }
}

/** A rod along the geodesic from the ball at `from` to the ball at `to`. */
function appendRod(b: MeshBuilder, space: Space, from: Mat4, to: Mat4, radius: number): void {
  // The neighbour as seen from this ball: its distance and direction.
  const q = transformVec(space.inverse(from), transformVec(to, vec4(0, 0, 0, 1)));
  const frame = multiply(from, rotationTowards([q[0], q[1], q[2]]));
  appendMoved(b, geodesicTube(space, space.distanceFromOrigin(q), radius, 6, 6), frame);
}

/**
 * Lays the grid out: every ball at the point reached from the centre by the grid vector
 * (geodesic polar placement), rods along geodesics between neighbours. In E³ that is a cubic
 * grid; in H³ it spreads out, in S³ it bunches up. `thickness` of the rods is in metres.
 */
export function layOutGrid({ space, unit }: ScaledSpace, thickness: number): Grid {
  const index = new Map<string, Mat4>();
  const places: Mat4[] = [];
  let centre = 0;
  for (let i = -CELLS; i <= CELLS; i++)
    for (let j = -CELLS; j <= CELLS; j++)
      for (let k = -CELLS; k <= CELLS; k++) {
        const v = [i * SPACING, j * SPACING, k * SPACING];
        if (space.curvature === 1 && Math.hypot(...v) >= MOST_OF_SPHERE * Math.PI * unit) continue;
        const m = space.translation(v[0] / unit, v[1] / unit, v[2] / unit);
        index.set(`${i},${j},${k}`, m);
        if (i === 0 && j === 0 && k === 0) centre = places.length;
        places.push(m);
      }
  const radius = thickness / 2 / unit;
  const builders = [new MeshBuilder(), new MeshBuilder(), new MeshBuilder()];
  for (const [key, from] of index) {
    const at = key.split(",").map(Number);
    builders.forEach((b, axis) => {
      const to = index.get(at.map((x, i) => (i === axis ? x + 1 : x)).join(","));
      if (to) appendRod(b, space, from, to, radius);
    });
  }
  return {
    places,
    centre,
    ball: ball(space, 2.4 * radius, 8, 12),
    rods: builders.map((b) => b.build()),
  };
}
