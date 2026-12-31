import { describe, expect, it } from "vitest";
import { clockText, strokesOf } from "./clock";

describe("the clocks of the twins' trip", () => {
  it("show full tenths of a second", () => {
    expect([-1, 0, 0.3, 4.19, 9.999, 10, 250].map(clockText)).toEqual(
      ["0.0", "0.0", "0.3", "4.1", "9.9", "10.0", "99.9"], // prettier-ignore
    );
  });

  it("light the bars of a pocket calculator", () => {
    // 8 has all seven bars, 1 has two, and the dot is one.
    expect(strokesOf(8.1)).toHaveLength(7 + 1 + 2);
    expect(strokesOf(10)).toHaveLength(2 + 6 + 1 + 6);
    for (const [x, y, w, h] of strokesOf(88.8)) {
      expect(Math.abs(x) + w / 2).toBeLessThan(1.25);
      expect(Math.abs(y) + h / 2).toBeLessThanOrEqual(0.5 + 1e-9);
    }
  });
});
