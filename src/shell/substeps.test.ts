import { describe, expect, it } from "vitest";
import { substeps } from "./substeps";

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

  it("steps on every frame, whatever the display's rate and the rounding of its clock", () => {
    // Frame stamps as browsers give them, rounded to 0.1 ms. A fixed-step accumulator skipped a
    // third of these frames at 60 Hz and every second one at 120 Hz with a 1/60 s step.
    for (const hz of [60, 75, 120, 144, 240])
      for (const maxH of [1 / 60, 1 / 120]) {
        let last = 0;
        let total = 0;
        for (let i = 1; i <= 600; i++) {
          const now = Math.round((i / hz) * 1e4) / 1e4;
          let steps = 0;
          substeps(now - last, maxH, (h) => {
            steps++;
            total += h;
          });
          last = now;
          expect(steps).toBeGreaterThanOrEqual(1);
          expect(steps).toBeLessThanOrEqual(Math.ceil(1 / hz / maxH) + 1);
        }
        expect(total).toBeCloseTo(last, 9);
      }
  });

  it("does nothing for a frame of no length", () => {
    let n = 0;
    substeps(0, 1 / 60, () => n++);
    substeps(-1, 1 / 60, () => n++);
    expect(n).toBe(0);
  });
});
