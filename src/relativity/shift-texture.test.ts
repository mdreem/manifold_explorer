import { describe, expect, it } from "vitest";
import { halfBits } from "./shift-texture";

/** The number that 16 bits stand for (IEEE 754 binary16, normal numbers). */
const value = (h: number): number =>
  (h & 0x8000 ? -1 : 1) * (h & 0x7fff ? 2 ** (((h >> 10) & 31) - 15) * (1 + (h & 1023) / 1024) : 0);

describe("halfBits", () => {
  it("knows the usual ones", () => {
    expect([0, 1, -2, 0.5, 65504].map(halfBits)).toEqual([0, 0x3c00, 0xc000, 0x3800, 0x7bff]);
  });

  it("is within half a step of the number, also next to a power of two", () => {
    for (const x of [0.1, -0.7152, 1.9999, 3.14159, 123.456, 0.00012, -4095.9])
      expect(Math.abs(value(halfBits(x)) / x - 1)).toBeLessThanOrEqual(2 ** -11);
  });

  it("stays finite beyond its range", () => {
    expect(value(halfBits(1e9))).toBe(65504);
    expect(value(halfBits(-1e9))).toBe(-65504);
    expect(value(halfBits(1e-9))).toBe(0);
  });
});
