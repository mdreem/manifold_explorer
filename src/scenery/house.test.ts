import { describe, expect, it } from "vitest";
import { TEXTURED_VERTEX_BYTES, type TexturedMeshData } from "../render/curved/textured-mesh";
import { DEEP_FOOTING, HOUSES, HOUSE_DETAIL, type HouseStyle, houseMeshes } from "./house";

type P = [number, number, number];

function points(m: TexturedMeshData): P[] {
  const view = new DataView(m.vertices.buffer);
  return Array.from({ length: m.vertices.length / TEXTURED_VERTEX_BYTES }, (_, i) => {
    const at = i * TEXTURED_VERTEX_BYTES;
    return [0, 4, 8].map((o) => view.getFloat32(at + o, true)) as P;
  });
}

const all = Object.entries(HOUSES) as [string, HouseStyle][];

describe.each(all)("%s house", (_, style) => {
  const meshes = houseMeshes(style);

  it("stands on its footing and is as large as a small house", () => {
    for (const m of meshes) {
      const ps = points(m);
      expect(ps.flat().every(Number.isFinite)).toBe(true);
      expect(Math.min(...ps.map((p) => p[1]))).toBeCloseTo(-DEEP_FOOTING);
      expect(Math.max(...ps.map((p) => p[1]))).toBeLessThan(7);
      // What scenery.ts and plant.ts count on.
      expect(Math.max(...ps.map((p) => Math.hypot(...p)))).toBeLessThan(7);
      expect(Math.max(...ps.map((p) => Math.hypot(p[0], p[2])))).toBeLessThan(6);
    }
  });

  it("keeps out of the ground where the ground is seen from below", () => {
    for (const m of houseMeshes(style, 0.02))
      expect(Math.min(...points(m).map((p) => p[1]))).toBeGreaterThan(-0.05);
  });

  it("has no edge too long to follow the curved space", () => {
    meshes.forEach((m, level) => {
      const ps = points(m);
      const limit = HOUSE_DETAIL[level].cell * 1.6;
      for (let i = 0; i < m.indices.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => ps[m.indices[i + k]]);
        for (const [p, q] of [
          [a, b],
          [b, c],
          [c, a],
        ])
          expect(Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])).toBeLessThan(limit);
      }
    });
  });

  it("is much cheaper from far away", () => {
    const [near, far] = meshes.map((m) => m.indices.length / 3);
    expect(near).toBeLessThan(7000);
    expect(far).toBeLessThan(0.4 * near);
  });
});
