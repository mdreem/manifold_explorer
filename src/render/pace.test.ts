import { describe, expect, it } from "vitest";
import { type Goal, Pace, RAY_SHARES } from "./pace";

const FLUID: Goal = { budget: 7, coarsest: 3 };

/** Draws so many pictures that take `full` ms with all rays, with readings two pictures late; the levels it chose. */
function run(pace: Pace, full: (i: number) => number, goal = FLUID, pictures = 200): number[] {
  const levels: number[] = [];
  for (let i = 0; i < pictures; i++) {
    levels.push(pace.level(goal));
    if (i < 2) continue;
    const then = levels[i - 2];
    pace.took(full(i - 2) * RAY_SHARES[then] * (then ? 1 / 1.5 : 1), then, goal);
  }
  return levels;
}

describe("the pace of the pictures", () => {
  it("settles on the finest that is in time, and stays there", () => {
    for (const [full, level] of [
      [3, 0],
      [15, 1],
      [30, 2],
      [100, 3],
      [900, 3],
    ]) {
      const levels = run(new Pace(), () => full);
      expect(new Set(levels.slice(50))).toEqual(new Set([level]));
    }
  });

  it("gets no coarser than allowed, also when that changes on the way", () => {
    const pace = new Pace();
    run(pace, () => 900);
    expect(new Set(run(pace, () => 900, { budget: 13, coarsest: 2 }))).toEqual(new Set([2]));
  });

  it("does not care about one slow picture, but soon about more", () => {
    const pace = new Pace();
    run(pace, () => 3);
    expect(new Set(run(pace, (i) => (i === 50 ? 60 : 3)))).toEqual(new Set([0]));
    expect(run(pace, () => 50, FLUID, 10).at(-1)).toBeGreaterThanOrEqual(2);
  });

  it("starts the next motion in full after a full picture that was fast", () => {
    const pace = new Pace();
    pace.took(5, 0, FLUID);
    expect(pace.level(FLUID)).toBe(0);
  });
});
