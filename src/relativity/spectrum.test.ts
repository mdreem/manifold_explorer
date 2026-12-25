import { describe, expect, it } from "vitest";
import { blackbodyRgb } from "../bh/blackbody";
import { bands, luminance, shiftOf } from "./spectrum";

/** The picture of a surface with these five numbers, shifted by D. */
function seen(D: number, v: readonly number[]): number[] {
  const s = shiftOf(D);
  return [0, 1, 2].map(
    (i) => Math.exp(s.logWhite) * v.reduce((sum, x, j) => sum + x * s.columns[j][i], 0),
  );
}

describe("Doppler-shifted surface colours", () => {
  it("have bands that add up to 1 and are never negative", () => {
    for (let l = 50; l < 20000; l *= 1.05) {
      const b = bands(l);
      expect(b.reduce((s, x) => s + x, 0)).toBeCloseTo(1, 10);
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

  it("brighten like a black body whose temperature is multiplied by D", () => {
    // White paint in plain sunlight; the ozone layer does not matter for light from the infrared.
    for (const D of [1.1, 2, 5]) {
      const y = luminance(seen(D, [1, 1, 1, 1, 1]));
      const hot = luminance(blackbodyRgb(5778 * D)) / luminance(blackbodyRgb(5778));
      expect(y / hot).toBeGreaterThan(0.97);
      expect(y / hot).toBeLessThan(1.03);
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
});
