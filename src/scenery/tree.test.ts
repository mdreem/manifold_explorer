import { describe, expect, it } from "vitest";
import { TEXTURED_VERTEX_BYTES } from "../render/curved/textured-mesh";
import { SPECIES, type Species, branchRadii, crownRadius, growSkeleton, treeMeshes } from "./tree";

const all = Object.entries(SPECIES) as [string, Species][];

describe.each(all)("%s", (_, s) => {
  const nodes = growSkeleton(s, 1);

  it("is one tree: every node grew from an earlier one, within the crown's height", () => {
    nodes.forEach((n, i) => {
      expect(n.parent).toBeLessThan(i);
      expect(n.p.every(Number.isFinite)).toBe(true);
      expect(n.p[1]).toBeLessThan(s.crown.top + 0.5);
      expect(Math.hypot(n.p[0], n.p[2])).toBeLessThan(1.35 * s.crown.radius);
    });
    expect(nodes.filter((n) => n.parent < 0)).toHaveLength(1);
  });

  it("has branches that get no thicker towards the tips, and a plausible trunk", () => {
    const r = branchRadii(nodes, s.tip, s.exponent);
    nodes.forEach((n, i) => {
      if (n.parent >= 0) expect(r[i]).toBeLessThanOrEqual(r[n.parent] + 1e-12);
    });
    expect(r[0]).toBeGreaterThan(0.05);
    expect(r[0]).toBeLessThan(0.3);
  });

  it("gets much cheaper with every level of detail", () => {
    const triangles = treeMeshes(s, 1).map((m) => m.indices.length / 3);
    expect(triangles[0]).toBeLessThan(9000);
    expect(triangles[1]).toBeLessThan(0.45 * triangles[0]);
    expect(triangles[2]).toBeLessThan(0.45 * triangles[1]);
  });

  it("only indexes vertices it has, and is the same every time", () => {
    const [m] = treeMeshes(s, 5);
    expect(Math.max(...m.indices)).toBeLessThan(m.vertices.length / TEXTURED_VERTEX_BYTES);
    expect(treeMeshes(s, 5)[0]).toEqual(m);
  });
});

it("a crown is widest where it says, and closed at both ends", () => {
  const c = SPECIES.oak.crown;
  const y = c.bottom + c.widest * (c.top - c.bottom);
  expect(crownRadius(c, y)).toBeCloseTo(c.radius);
  expect(crownRadius(c, c.bottom)).toBe(0);
  expect(crownRadius(c, c.top)).toBe(0);
});
