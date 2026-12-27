import { describe, expect, it } from "vitest";
import { splitRects } from "./split";

describe("splitRects", () => {
  it("puts panes side by side on a wide area and covers it", () => {
    const r = splitRects(1001, 400, 3, 2);
    expect(r.map((x) => x[1])).toEqual([0, 0, 0]);
    expect(r[0][0]).toBe(0);
    const last = r[2];
    expect(last[0] + last[2]).toBe(1001);
    // Each later pane starts after a 2 px gap.
    expect(r[1][0]).toBe(r[0][0] + r[0][2] + 2);
    expect(r[2][0]).toBe(r[1][0] + r[1][2] + 2);
  });

  it("stacks panes on a tall area", () => {
    const r = splitRects(390, 844, 2, 2);
    expect(r).toEqual([
      [0, 0, 390, 422],
      [0, 424, 390, 420],
    ]);
  });

  it("never makes a pane of negative size", () => {
    for (const [w, h] of [
      [1, 1],
      [2, 1],
      [1, 2],
    ])
      for (const [x, y, a, b] of splitRects(w, h, 2, 2)) {
        expect(Math.min(x, y, a, b)).toBeGreaterThanOrEqual(0);
        expect(x + a).toBeLessThanOrEqual(w);
        expect(y + b).toBeLessThanOrEqual(h);
      }
  });

  it("returns the whole area for one pane", () => {
    expect(splitRects(640, 480, 1, 2)).toEqual([[0, 0, 640, 480]]);
  });
});
