import { describe, expect, it } from "vitest";
import {
  HOUSE_DENSITY,
  MAX_HOUSES,
  MAX_TREES,
  TREE_DENSITY,
  houseCount,
  treeCount,
  wallArea,
} from "./world-case";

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

describe("houses knob", () => {
  it("keeps the old default of one house per 250 m², builds none at zero and caps the count", () => {
    expect(houseCount(2500, HOUSE_DENSITY)).toBe(10);
    expect(houseCount(2500, 0)).toBe(0);
    expect(houseCount(1e6, 10)).toBe(MAX_HOUSES);
  });
});
