import { describe, expect, it } from "vitest";
import { dot, length } from "../../math/vec4";
import {
  cell120,
  cell16,
  cell24,
  cell600,
  cell8,
  tetrahedra,
  nearestPairs,
  cell600Vertices,
} from "./polytopes";

describe("regular polytopes", () => {
  const cases = [
    ["8-cell", cell8, 16, 32, 0.5],
    ["16-cell", cell16, 8, 24, 0],
    ["24-cell", cell24, 24, 96, 0.5],
    ["600-cell", cell600, 120, 720, (1 + Math.sqrt(5)) / 4],
    ["120-cell", cell120, 600, 1200, 1 - 1 / (4 * ((1 + Math.sqrt(5)) / 2) ** 4)],
  ] as const;

  for (const [name, make, nv, ne, cosEdge] of cases) {
    it(`${name} has ${nv} vertices and ${ne} equal edges`, () => {
      const p = make();
      expect(p.vertices).toHaveLength(nv);
      expect(p.edges).toHaveLength(ne);
      for (const v of p.vertices) expect(length(v)).toBeCloseTo(1, 12);
      for (const [a, b] of p.edges)
        expect(dot(p.vertices[a], p.vertices[b])).toBeCloseTo(cosEdge, 9);
      // The start point is a cell centre: equidistant from the cell's vertices, none on it.
      const dots = p.vertices.map((v) => dot(v, p.cellCentre)).sort((a, b) => b - a);
      expect(dots[0]).toBeLessThan(1 - 1e-3);
      expect(dots[1]).toBeCloseTo(dots[0], 9);
    });
  }

  it("the 600-cell has 600 tetrahedral cells", () => {
    const v = cell600Vertices();
    expect(tetrahedra(v.length, nearestPairs(v))).toHaveLength(600);
  });
});
