import { describe, expect, it } from "vitest";
import {
  circularVelocity,
  field,
  horizon,
  isco,
  keplerOmega,
  lower,
  metric,
  pageThorneFlux,
  rk4,
  type State,
} from "./kerr";
import { SEAM, discFlux, discHeat, iscoConstants, plungeHeat, plungeVelocity } from "./plunge";

const SPINS = [0, 0.5, 0.94, 0.998];

/** Kerr–Schild (t, r, φ) components at (√(r² + a²), 0, 0) turned into (t, x, y, z). */
function cartesian(a: number, r: number, [t, ur, up]: number[]): number[] {
  // x + iy = (r + ia) e^{iφ}: ∂/∂φ turns, ∂/∂r points along e^{iφ}.
  const x = Math.hypot(r, a);
  return [t, (ur * r) / x, (-ur * a) / x + up * x, 0];
}

describe("gas falling from the inner edge of a thin disc", () => {
  it("is a 4-velocity with the constants of the innermost stable orbit, also inside the hole", () => {
    for (const a of SPINS) {
      const { energy, spin } = iscoConstants(a);
      for (const share of [0.999, 0.9, 0.7, 0.4, 0.1, 0.001]) {
        const r = 1 + (isco(a) - 1) * share;
        const x = Math.hypot(r, a);
        const u = cartesian(a, r, plungeVelocity(a, r));
        const low = lower(metric(a, x, 0, 0), u);
        expect(low.reduce((s, c, i) => s + c * u[i], 0)).toBeCloseTo(-1, 8);
        expect(-low[0]).toBeCloseTo(energy, 8);
        expect(x * low[2]).toBeCloseTo(spin, 8);
      }
    }
  });

  it("starts as the circular orbit", () => {
    for (const a of SPINS) {
      const x = Math.hypot(isco(a), a);
      const u = cartesian(a, isco(a), plungeVelocity(a, isco(a)));
      circularVelocity(a, x, 0).forEach((c, i) => expect(u[i]).toBeCloseTo(c, 6));
    }
  });

  it("follows the equations of motion through the horizon", () => {
    const a = 0.5;
    const r0 = isco(a) * 0.9;
    const x = Math.hypot(r0, a);
    const p = lower(metric(a, x, 0, 0), cartesian(a, r0, plungeVelocity(a, r0)));
    let s: State = Float64Array.from([0, x, 0, 0, ...p]);
    while (field(a, s[1], s[2], 0).r > 1.2) {
      const before = field(a, s[1], s[2], 0).r;
      s = rk4(a, s, 0.001);
      const after = field(a, s[1], s[2], 0).r;
      const mid = plungeVelocity(a, (before + after) / 2)[1];
      expect((after - before) / 0.001).toBeCloseTo(mid, 3);
    }
    expect(horizon(a)).toBeGreaterThan(1.2);
  });
});

describe("the heat of a disc that is pulled at its edge", () => {
  it("is Page and Thorne's without a pull, and not zero at the edge with one", () => {
    for (const a of SPINS) {
      expect(discFlux(a, 8, 0)).toBe(pageThorneFlux(a, 8));
      expect(discFlux(a, isco(a), 0)).toBeCloseTo(0, 12);
      expect(discFlux(a, isco(a), 0.01)).toBeGreaterThan(0);
    }
  });

  it("carries away all the work of the pull: its torque times the edge's rate of turning", () => {
    for (const a of [0, 0.5, 0.94]) {
      const { spin } = iscoConstants(a);
      // Light of energy −u_t per unit in the gas's frame reaches far away with that share.
      let sum = 0;
      const n = 40000;
      const [lo, hi] = [Math.log(isco(a)), Math.log(1e7)];
      for (let i = 0; i < n; i++) {
        const r = Math.exp(lo + ((i + 0.5) * (hi - lo)) / n);
        const x = Math.hypot(r, a);
        const energy = -lower(metric(a, x, 0, 0), circularVelocity(a, x, 0))[0];
        sum += (energy * (discFlux(a, r, 1) - pageThorneFlux(a, r)) * r * r * (hi - lo)) / n;
      }
      expect(sum / (spin * keplerOmega(a, isco(a)))).toBeCloseTo(1, 2);
    }
  });

  it("goes on without a jump, and rises slowly on the way in", () => {
    expect(plungeHeat(0, 6)).toBe(1);
    const heats = [5, 4, 3, 2].map((r) => plungeHeat(0, r));
    expect(heats).toEqual([...heats].sort((p, q) => p - q));
    expect(heats[3]).toBeLessThan(2);
  });
});

describe("the seam between the thin disc and the falling gas", () => {
  const PULLS = [0.002, 0.01, 0.05, 0.2];

  it("is the disc outside and the falling gas inside", () => {
    for (const a of SPINS) {
      const edge = isco(a);
      const [out, inside] = [edge * 1.3, edge * 0.8];
      expect(discHeat(a, out, 0.01)).toBeCloseTo(discFlux(a, out, 0.01) ** 0.25, 12);
      expect(discHeat(a, inside, 0.01)).toBeCloseTo(
        discFlux(a, edge, 0.01) ** 0.25 * plungeHeat(a, inside),
        12,
      );
    }
  });

  it("has no kink", () => {
    const d = 1e-3;
    for (const a of SPINS)
      for (const pull of PULLS) {
        const heat = (x: number) => discHeat(a, isco(a) * Math.exp(x), pull);
        for (let x = -0.3; x < 0.3; x += d / 3) {
          const bend = (heat(x + d) - 2 * heat(x) + heat(x - d)) / (d * d * heat(x));
          expect(Math.abs(bend)).toBeLessThan(60);
        }
      }
  });

  it("stays between the temperatures near it", () => {
    for (const a of SPINS)
      for (const pull of PULLS) {
        const heat = (x: number) => discHeat(a, isco(a) * Math.exp(x), pull);
        const ends = [heat(-SEAM), heat(SEAM)];
        for (let x = -SEAM; x < SEAM; x += 0.01) {
          expect(heat(x)).toBeGreaterThan(0.9 * Math.min(...ends));
          expect(heat(x)).toBeLessThan(1.1 * Math.max(...ends));
        }
      }
  });

  it("stays dark inside without a pull", () => {
    expect(discHeat(0.5, isco(0.5) * 0.95, 0)).toBeCloseTo(0, 3);
  });
});
