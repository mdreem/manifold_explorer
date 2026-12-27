import { describe, expect, it } from "vitest";
import {
  MOVING_STEPS,
  SHIFT_MAX,
  SHIFT_MIN,
  bands,
  logHeat,
  logSkylight,
  logSunlight,
  luminance,
  movingShift,
  shadeOf,
  shiftOf,
  shiftRows,
} from "./spectrum";

/** The picture of a surface with these five numbers, shifted by D. */
function seen(D: number, v: readonly number[]): number[] {
  const s = shiftOf(D);
  return [0, 1, 2].map(
    (i) => Math.exp(s.logWhite) * v.reduce((sum, x, j) => sum + x * s.columns[j][i], 0),
  );
}

describe("Doppler-shifted surface colours", () => {
  it("have bands that add up to 1 and are never negative", () => {
    for (let l = 50; l < 1900; l *= 1.05) {
      const b = bands(l);
      expect(b.reduce((s, x) => s + x, 0)).toBeCloseTo(1, 1);
      for (const x of b) expect(x).toBeGreaterThanOrEqual(0);
    }
  });

  it("are the painted colours at rest, whatever lies beyond the visible", () => {
    const out = seen(1, [0.7, 0.2, 0.4, 3, 2]);
    [0.7, 0.2, 0.4].forEach((x, i) => expect(out[i]).toBeCloseTo(x, 9));
  });

  it("get bluer and brighter ahead, redder and fainter behind", () => {
    const grey = [0.5, 0.5, 0.5, 0.5, 0.5];
    const [ahead, behind] = [seen(1.5, grey), seen(0.8, grey)];
    expect(ahead[2] / ahead[0]).toBeGreaterThan(1.2);
    expect(behind[2] / behind[0]).toBeLessThan(0.8);
    expect(luminance(ahead)).toBeGreaterThan(2 * luminance(behind));
  });

  it("follow the standard sunlight: dark where water vapour takes it out, blue in the sky", () => {
    const [clear, wet] = [1250, 1390].map((l) => Math.exp(logSunlight(l)));
    expect(wet).toBeLessThan(0.05 * clear);
    const share = (l: number): number => Math.exp(logSkylight(l) - logSunlight(l));
    expect(share(420)).toBeGreaterThan(2 * share(700));
  });

  it("give way to the light of warmth beyond about 3 to 5 µm", () => {
    // A grey wall that reflects 0.2, and what it gives off itself.
    const ratio = (l: number): number => Math.exp(logHeat(l) - logSunlight(l)) / 0.2;
    expect(ratio(3000)).toBeLessThan(1);
    expect(ratio(5000)).toBeGreaterThan(1);
    // Seen from a ship: nothing at 0.9 c, more than all sunlight at 0.98 c.
    const glow = (D: number): number => luminance(shiftOf(D).columns[6]);
    expect(glow(4.36)).toBeLessThan(0.01);
    expect(glow(9.95)).toBeGreaterThan(10);
  });

  it("are numbers at every shift", () => {
    expect(shiftRows().every(Number.isFinite)).toBe(true);
  });

  it("are the same for a thing that moves with no shift on the way in", () => {
    for (const i of [100, 128, 160]) {
      const D = SHIFT_MIN * (SHIFT_MAX / SHIFT_MIN) ** (i / (MOVING_STEPS - 1));
      const [a, b] = [movingShift(i, 0), shiftOf(D)];
      expect(a.logWhite).toBeCloseTo(b.logWhite, 9);
      a.columns.forEach((c, j) => c.forEach((x, n) => expect(x).toBeCloseTo(b.columns[j][n], 9)));
    }
  });

  it("turn red paint green when it comes at you, and foliage bright by its infrared", () => {
    const red = seen(1.2, [0.8, 0.05, 0.05, 0.05, 0.05]);
    expect(red[1]).toBeGreaterThan(red[0]);
    const leaf = [0.05, 0.12, 0.03];
    const dull = luminance(seen(1.6, [...leaf, 0.1, 0.05]));
    const bright = luminance(seen(1.6, [...leaf, 0.5, 0.05]));
    expect(bright).toBeGreaterThan(3 * dull);
  });

  it("makes shade bluer than sunlight at rest, and dark in the infrared", () => {
    const [r, g, b] = shadeOf(1);
    expect(luminance([r, g, b])).toBeCloseTo(1, 1);
    expect(b).toBeGreaterThan(1.2);
    expect(r).toBeLessThan(0.9);
    // At D = 2 the blue is what left at about 0.9 µm, where the sky gives 0.6 of its share.
    expect(shadeOf(2)[2]).toBeCloseTo(0.6, 1);
    expect(Math.max(...shadeOf(4))).toBeLessThan(0.35);
  });
});
