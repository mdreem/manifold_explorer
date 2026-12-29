import { describe, expect, it } from "vitest";
import { BALL } from "../../noise/field";
import { clocks } from "./diagram";
import { Landscape, camera, relief } from "./landscape";

const FRAME = { width: 440, top: 22, bottom: 270 };
const NOISE = { strength: 0.01, size: 2.5, fine: 0, pattern: 1 };

describe("the landscape on the map", () => {
  it("shows the whole disc, with your left on the left, whichever way you look", () => {
    for (const a of [0, 1, 2.5, 4]) {
      const ahead = [Math.cos(a), Math.sin(a)] as const;
      const to = camera(ahead, FRAME);
      for (let b = 0; b < 6.3; b += 0.1) {
        const { x, y } = to(BALL * Math.cos(b), BALL * Math.sin(b), 0);
        expect(x).toBeGreaterThan(0);
        expect(x).toBeLessThan(FRAME.width);
        expect(y).toBeGreaterThan(FRAME.top);
        expect(y).toBeLessThan(FRAME.bottom);
      }
      const left = to(-5 * ahead[1], 5 * ahead[0], 0);
      const front = to(5 * ahead[0], 5 * ahead[1], 0);
      expect(left.x).toBeLessThan(FRAME.width / 2 - 20);
      expect(front.far).toBeGreaterThan(left.far);
      expect(to(0, 0, 1).y).toBeLessThan(to(0, 0, 0).y);
    }
  });

  it("has dips below and bumps above, the higher the stronger the noise", () => {
    const land = new Landscape();
    const [low, high] = land.extremes(NOISE, 0);
    expect(low).toBeLessThan(-0.01);
    expect(high).toBeGreaterThan(0.01);
    const [low3] = land.extremes({ ...NOISE, strength: 0.03 }, 0);
    expect(low3 / low).toBeCloseTo(3, 6);
    // In the same place, weak noise stays lower though it is raised more.
    expect(relief(1e-5)).toBeGreaterThan(relief(0.1));
    expect(relief(1e-5) * 1e-5).toBeLessThan(relief(0.1) * 0.1);
    expect(relief(0)).toBe(0);
    expect(land.extremes({ ...NOISE, strength: 0 }, 0).map(Math.abs)).toEqual([0, 0]);
  });

  it("is painted where the disc is, and see-through around it", () => {
    const sight = { ...FRAME, noise: NOISE, z: 0, ahead: [0, 1] as const };
    const { width, height, data } = new Landscape().paint(sight, 1);
    expect([width, height]).toEqual([440, 270]);
    const alpha = (x: number, y: number) => data[4 * (Math.round(y) * width + Math.round(x)) + 3];
    const to = camera(sight.ahead, FRAME);
    // No gaps between the triangles.
    for (let r = 0; r < BALL; r += 0.37)
      for (let b = 0; b < 6.3; b += 0.13) {
        const { x, y } = to(r * Math.cos(b), r * Math.sin(b), 0);
        expect(alpha(x, y)).toBe(255);
      }
    expect(alpha(2, 24)).toBe(0);
    expect(alpha(437, 268)).toBe(0);
  });

  it("has no ground off the disc", () => {
    const on = new Landscape().ground({ ...FRAME, noise: NOISE, z: 0, ahead: [0, 1] });
    expect(on([0, 0, 0])).toBeDefined();
    expect(on([0, 2 * BALL, 0])).toBeUndefined();
  });

  it("tells how much slower or faster clocks run", () => {
    expect(clocks(-0.016)).toBe("−1.6 %");
    expect(clocks(0.3)).toBe("+35 %");
    expect(clocks(2.3e-5)).toBe("+0.0023 %");
    expect(clocks(0)).toBe("0 %");
  });
});
