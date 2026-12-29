import { describe, expect, it } from "vitest";
import { Pace, SHARES } from "./pace";

/** Draws so many pictures that take `full` ms at full size, with readings two pictures late; the levels it chose. */
function run(pace: Pace, full: (i: number) => number, pictures = 200): number[] {
  const levels: number[] = [];
  for (let i = 0; i < pictures; i++) {
    levels.push(pace.level);
    if (i >= 2) pace.took(full(i - 2) * SHARES[levels[i - 2]] ** 2, levels[i - 2]);
  }
  return levels;
}

describe("the pace of the pictures", () => {
  it("settles on the finest that is in time, and stays there", () => {
    for (const [full, level] of [
      [3, 0],
      [10, 1],
      [24, 2],
      [50, 3],
      [500, 4],
    ]) {
      const levels = run(new Pace(), () => full);
      expect(new Set(levels.slice(50))).toEqual(new Set([level]));
    }
  });

  it("does not care about one slow picture, but soon about more", () => {
    const pace = new Pace();
    run(pace, () => 3);
    expect(new Set(run(pace, (i) => (i === 50 ? 60 : 3)))).toEqual(new Set([0]));
    expect(run(pace, () => 50, 10).at(-1)).toBeGreaterThanOrEqual(2);
  });

  it("starts the next motion in full after a full picture that was fast", () => {
    const pace = new Pace();
    pace.took(5, 0);
    expect(pace.level).toBe(0);
  });
});
