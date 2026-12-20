import { describe, expect, it } from "vitest";
import { MAX_TREES, TREE_DENSITY, treeCount, wallArea } from "./world-case";

describe("trees knob", () => {
  it("keeps the old default of one tree per 25 m²", () => {
    expect(treeCount(2500, TREE_DENSITY)).toBe(100);
  });

  it("plants none at zero and caps the count", () => {
    expect(treeCount(wallArea(15, 2), 0)).toBe(0);
    expect(treeCount(wallArea(200, Math.PI / 2), 200)).toBe(MAX_TREES);
  });

  it("measures the wall as a round sphere of radius R sin ρ", () => {
    expect(wallArea(10, Math.PI / 2)).toBeCloseTo(4 * Math.PI * 100);
  });
});
