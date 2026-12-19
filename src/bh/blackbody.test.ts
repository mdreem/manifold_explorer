import { describe, expect, it } from "vitest";
import { blackbodyRgb } from "./blackbody";

describe("black-body colour", () => {
  it("is red when cool, white near 6500 K, blue when hot", () => {
    const [r1, , b1] = blackbodyRgb(2500);
    expect(r1).toBeGreaterThan(3 * b1);
    const [r2, g2, b2] = blackbodyRgb(6500);
    expect(Math.abs(r2 - b2) / g2).toBeLessThan(0.12);
    const [r3, , b3] = blackbodyRgb(20000);
    expect(b3).toBeGreaterThan(1.3 * r3);
  });

  it("brightens as T⁴ when hot (Stefan–Boltzmann, roughly, in the visible tail)", () => {
    const y = (T: number) => blackbodyRgb(T).reduce((s, v) => s + v, 0);
    expect(y(8000)).toBeGreaterThan(5 * y(5000));
  });
});
