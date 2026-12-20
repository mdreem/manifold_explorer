import { describe, expect, it } from "vitest";
import { FixedStep, substeps } from "./fixed-step";

describe("FixedStep", () => {
  it("runs the same number of steps regardless of frame rate", () => {
    const count = (dt: number, frames: number): number => {
      const s = new FixedStep(1 / 120);
      let n = 0;
      for (let i = 0; i < frames; i++) s.advance(dt, () => n++);
      return n;
    };
    expect(Math.abs(count(1 / 30, 30) - count(1 / 144, 144))).toBeLessThanOrEqual(1);
  });

  it("caps the steps after a long stall", () => {
    const s = new FixedStep(0.01, 5);
    let n = 0;
    s.advance(10, () => n++);
    expect(n).toBe(5);
  });
});

describe("substeps", () => {
  it("covers exactly dt in equal steps no longer than the limit", () => {
    const hs: number[] = [];
    substeps(0.055, 1 / 120, (h) => hs.push(h));
    expect(hs.length).toBe(7);
    expect(hs.reduce((a, b) => a + b)).toBeCloseTo(0.055, 12);
    expect(Math.max(...hs)).toBeLessThanOrEqual(1 / 120);
  });

  it("caps a stalled frame", () => {
    let t = 0;
    substeps(10, 0.01, (h) => (t += h), 0.25);
    expect(t).toBeCloseTo(0.25, 12);
  });
});
