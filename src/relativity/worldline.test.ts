import { describe, expect, it } from "vitest";
import { type V3, lookBack, lookBackAlong } from "./worldline";

describe("retarded positions", () => {
  it("put a moving thing on the past light cone", () => {
    const x: V3 = [3, -2, 10];
    const v: V3 = [0.7, 0.1, -0.4];
    const s = lookBack(x, v);
    expect(s).toBeGreaterThan(0);
    expect(Math.hypot(...x.map((c, i) => c - v[i] * s))).toBeCloseTo(s, 9);
  });

  it("show something at rest where it is, and something coming straight at you further off", () => {
    expect(lookBack([0, 0, -8], [0, 0, 0])).toBeCloseTo(8, 12);
    // Now 8 m away and coming at c/2, it was 16 m away when the light left.
    expect(lookBack([0, 0, -8], [0, 0, 0.5])).toBeCloseTo(16, 12);
  });

  it("agree for a curved path and its straight version", () => {
    const v: V3 = [0.2, 0, 0.3];
    const x: V3 = [5, 1, 4];
    const path = (s: number): V3 => [x[0] - v[0] * s, x[1], x[2] - v[2] * s];
    expect(lookBackAlong(path)).toBeCloseTo(lookBack(x, v), 3);
  });
});
