import { describe, expect, it } from "vitest";
import {
  FLAT,
  HYPERBOLIC,
  SPHERICAL,
  distanceBetween,
  logFromOrigin,
  spaceOfCurvature,
} from "./space";

describe("logFromOrigin", () => {
  it("inverts exp in all three spaces", () => {
    for (const s of [SPHERICAL, FLAT, HYPERBOLIC]) {
      const v = logFromOrigin(s, s.exp(0.3, -0.7, 1.1));
      expect(v[0]).toBeCloseTo(0.3, 9);
      expect(v[1]).toBeCloseTo(-0.7, 9);
      expect(v[2]).toBeCloseTo(1.1, 9);
    }
  });
});

describe("spaceOfCurvature", () => {
  const a = [2, 0, 0];
  const b = [0, 2, 0];
  const flat = Math.hypot(2, 2);
  it("is flat for tiny K", () => {
    expect(spaceOfCurvature(0).space).toBe(FLAT);
    expect(distanceBetween(spaceOfCurvature(0), a, b)).toBeCloseTo(flat, 9);
  });
  it("approaches flat distances continuously from both sides", () => {
    for (const K of [1e-3, -1e-3]) {
      expect(distanceBetween(spaceOfCurvature(K), a, b)).toBeCloseTo(flat, 2);
    }
  });
  it("brings points together in S³ and pushes them apart in H³", () => {
    expect(distanceBetween(spaceOfCurvature(0.06), a, b)).toBeLessThan(flat);
    expect(distanceBetween(spaceOfCurvature(-0.06), a, b)).toBeGreaterThan(flat);
  });
  it("keeps distances along a ray from the origin in metres", () => {
    for (const K of [0.06, -0.06]) {
      expect(distanceBetween(spaceOfCurvature(K), [0, 0, 0], [0, 0, 3])).toBeCloseTo(3, 9);
    }
  });
});
