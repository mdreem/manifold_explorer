import { describe, expect, it } from "vitest";
import { dopplerFactor, restCos } from "../math/boost";
import { addVelocity, dopplerSeen, restDirection } from "./observer";
import type { V3 } from "./worldline";

describe("a moving observer", () => {
  it("adds velocities as Einstein does", () => {
    const v = addVelocity([0.5, 0, 0], [1, 0, 0], 0.5);
    expect(v[0]).toBeCloseTo(0.8, 12);
    // Across: the ship's clock slows the other one down, by √(1 − 0.6²).
    const w = addVelocity([0.6, 0, 0], [0, 1, 0], 0.5);
    expect(w[0]).toBeCloseTo(0.6, 12);
    expect(w[1]).toBeCloseTo(0.4, 12);
    expect(Math.hypot(...addVelocity([0.99, 0, 0], [0, 0, 1], 0.99))).toBeLessThan(1);
  });

  it("sees aberration and Doppler shift by the textbook formulas", () => {
    const v: V3 = [0, 0, -0.8];
    for (const c of [-0.9, 0, 0.6, 1]) {
      const seen: V3 = [Math.sqrt(1 - c * c), 0, -c];
      expect(-restDirection(v, seen)[2]).toBeCloseTo(restCos(0.8, c), 12);
      expect(dopplerSeen(v, seen)).toBeCloseTo(dopplerFactor(0.8, c), 12);
    }
  });
});
