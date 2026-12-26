import { describe, expect, it } from "vitest";
import { derivatives } from "./kerr";

/** A line-for-line port of deriv0 in wgsl/space.wgsl (the a = 0 pipeline). */
function deriv0(s: ArrayLike<number>): number[] {
  const x = [s[1], s[2], s[3]];
  const p = [s[5], s[6], s[7]];
  const ir = 1 / Math.hypot(x[0], x[1], x[2]);
  const l = x.map((c) => c * ir);
  const f = 2 * ir;
  const lp = l[0] * p[0] + l[1] * p[1] + l[2] * p[2];
  const L = -s[4] + lp;
  const dx = p.map((c, i) => c - f * L * l[i]);
  const dp = p.map((c, i) => -L * L * ir * ir * l[i] + f * L * ir * (c - l[i] * lp));
  return [...dx, ...dp];
}

describe("Schwarzschild fast path", () => {
  it("matches the general Kerr derivatives at a = 0", () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    for (let n = 0; n < 200; n++) {
      const s = Float64Array.of(0, 20 * rnd(), 20 * rnd(), 20 * rnd(), -1, rnd(), rnd(), rnd());
      if (Math.hypot(s[1], s[2], s[3]) < 2.5) continue;
      const out = new Float64Array(8);
      derivatives(0, s, out);
      const want = [out[1], out[2], out[3], out[5], out[6], out[7]];
      deriv0(s).forEach((v, i) => expect(v).toBeCloseTo(want[i], 12));
    }
  });
});
