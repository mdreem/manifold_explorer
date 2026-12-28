import { describe, expect, it } from "vitest";
import {
  clockRate,
  edgeOf,
  followRay,
  groundSpeed,
  hoverG,
  kmOf,
  orbitRate,
  orbitSpeed,
  secondsOf,
  visibleShare,
} from "./star";

const F = (u: number) => u * u * (1 - 2 * u);
const FAR = 1e7;

/**
 * The same by another way: φ = ∫ du/u′ and t = ∫ du/(b F u′), by the midpoint rule. With u = goal − d s²
 * nothing is infinite at a grazing end.
 */
function integrate(radius: number, r: number, aim: number): { angle: number; delay: number } {
  const b = (r * Math.sin(aim)) / clockRate(r);
  const goal = 1 / radius;
  const d = goal - 1 / r;
  const n = 200000;
  let angle = 0;
  let delay = 0;
  for (let i = 0; i < n; i++) {
    const s = (i + 0.5) / n;
    const u = goal - d * s * s;
    const w = (2 * d * s) / Math.sqrt(1 / (b * b) - F(u)) / n;
    angle += w;
    delay += w / (b * F(u));
  }
  return { angle, delay };
}

describe("light from the star", () => {
  it.each([
    [4.08, 16],
    [6, 50],
    [3.2, 9],
    [2.5, 20],
  ])("takes the way and the time that an integral gives (R = %f, r = %f)", (radius, r) => {
    const edge = edgeOf(radius, r);
    for (const part of [0.01, 0.3, 0.7, 0.95]) {
      const ray = followRay(radius, r, part * edge);
      const exact = integrate(radius, r, part * edge);
      expect(ray.hit).toBe(true);
      expect(ray.angle).toBeCloseTo(exact.angle, 6);
      expect(ray.delay).toBeCloseTo(exact.delay, 5);
    }
  });

  /**
   * Beloborodov 2002, section 3: cos ψ of the last visible place from far away. His numbers are up to
   * 0.0023 above these. An integral without the stepping (the last column) agrees with ours.
   */
  it.each([
    [2, -0.886, -0.88757],
    [2.5, -0.633, -0.63528],
    [3, -0.484, -0.48594],
  ])("shows as much of the star as in the literature at R = %f r_g", (size, paper, exact) => {
    const cos = 1 - 2 * visibleShare(2 * size, FAR);
    expect(cos).toBeCloseTo(exact, 3);
    expect(Math.abs(cos - paper)).toBeLessThan(0.0025);
  });

  it("shows half of a star without gravity, and 93 % of PSR J0740+6620", () => {
    expect(visibleShare(1e5, 1e10)).toBeCloseTo(0.5, 4);
    expect(visibleShare(12.49 / kmOf(2.073), FAR)).toBeCloseTo(0.931, 2);
  });

  it("ends on the star just inside its edge and in the sky just outside", () => {
    for (const [radius, r] of [
      [4.08, 16],
      [2.5, 20],
      [2.5, 2.8],
    ]) {
      const edge = edgeOf(radius, r);
      expect(followRay(radius, r, edge + 1e-5).hit).toBe(false);
      expect(followRay(radius, r, edge - 1e-5).hit).toBe(true);
    }
    // Standing on the ground: the horizon is level, or above it if light can circle.
    expect(edgeOf(4.08, 4.08)).toBeCloseTo(Math.PI / 2, 6);
    expect(edgeOf(2.5, 2.5)).toBeGreaterThan(Math.PI / 2);
  });

  it("is bent by 4/b, and 15π/4b² more, if it passes far out", () => {
    const r = 1e6;
    const aim = 1e-3;
    const { hit, angle } = followRay(4, r, aim, { h: 0.01 });
    expect(hit).toBe(false);
    const b = (r * Math.sin(aim)) / clockRate(r);
    expect(angle - (Math.PI - aim)).toBeCloseTo(4 / b + (15 * Math.PI) / 4 / (b * b), 6);
  });
});

describe("clocks and motion", () => {
  it("has Kepler's orbits, with half the speed of light at the innermost stable one", () => {
    expect(orbitSpeed(6)).toBeCloseTo(0.5, 12);
    expect(orbitSpeed(3)).toBe(1);
    // The speed from the change of place: r dφ over the time that passes there.
    expect((9 * orbitRate(9)) / clockRate(9)).toBeCloseTo(orbitSpeed(9), 12);
  });

  it("gives PSR J0740+6620 a ground that moves at 13 % of light speed", () => {
    const omega = 2 * Math.PI * 346.53 * secondsOf(2.073);
    expect(groundSpeed(12.49 / kmOf(2.073), omega, 1)).toBeCloseTo(0.127, 3);
  });

  it("has Newton's gravity far away", () => {
    // The sun's pull at the distance of the Earth: 5.93 mm/s².
    expect(hoverG(1.495979e8 / kmOf(1), 1) * 9.80665).toBeCloseTo(0.00593, 5);
  });
});
