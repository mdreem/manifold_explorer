import { describe, expect, it } from "vitest";
import {
  FLOW_ROWS,
  TYPICAL_FLOW,
  flowDensity,
  flowHeight,
  flowMotion,
  flowRows,
  flowTable,
  flowVelocity,
  synchrotronTable,
} from "./flow";
import { thermalSynchrotron } from "./flow";
import { horizon, isco, keplerOmega } from "./kerr";

const SPINS = [0, 0.3, 0.7, 0.94, 0.998];

describe("the thick, hot flow", () => {
  it("leaves out only gas that is dark even for a camera that sees it bluer", () => {
    for (const temperature of [15e9, 45e9, 150e9])
      for (const blue of [1, 3, Infinity]) {
        const t = flowTable(0.94, temperature);
        const rows = flowRows(t, blue);
        expect(rows).toBeGreaterThan(2);
        if (blue === Infinity) expect(8 * rows).toBe(t.length);
        for (let i = rows; i < t.length / 8; i++) {
          // Red light at 700 nm against the critical frequency, shifted as far as it may be.
          const x = 4.28e14 / (2 * blue * Math.exp(t[8 * i + 2]));
          expect(thermalSynchrotron(x)).toBeLessThan(1e-7 * thermalSynchrotron(1));
        }
      }
  });

  it("moves slower than light everywhere outside the horizon, at every height, inwards", () => {
    for (const a of SPINS)
      for (let q = Math.log(horizon(a) * 1.0005); q < 5; q += 0.02)
        for (const c of [0, 0.3, 0.6, 0.9, 0.999]) {
          const [ut, ur] = flowVelocity(a, Math.exp(q), c);
          expect(ut).toBeGreaterThan(1);
          expect(Number.isFinite(ut)).toBe(true);
          expect(ur).toBeLessThan(0);
        }
  });

  it("crosses the horizon smoothly: its energy and its Kerr–Schild time rate stay finite", () => {
    for (const a of [0, 0.5, 0.94]) {
      const rates = [1e-3, 1e-4, 1e-5].map((e) => {
        const r = horizon(a) * (1 + e);
        const [ut, ur] = flowVelocity(a, r, 0.2);
        return ut + (2 * r * ur) / (r * r - 2 * r + a * a);
      });
      expect(rates[2]).toBeGreaterThan(0);
      expect(rates[2] / rates[1]).toBeCloseTo(1, 1);
    }
  });

  // Table 3 of Bhusal et al. 2026 lists the version with a constant half-way blend; its free fall
  // and orbits are what this one blends, with the weight of their table 2.
  it("blends the orbit and the free fall as in the paper", () => {
    const at = (r: number, weight: number, orbit: number[], fall: number[]) => {
      const { ur, omega } = flowMotion(0, r);
      const mix = 1 - 0.95 * weight;
      expect(-ur).toBeCloseTo(orbit[0] + mix * (fall[0] - orbit[0]), 2);
      expect(omega).toBeCloseTo(orbit[1] + mix * (fall[1] - orbit[1]), 2);
    };
    at(6, 0.5, [0, 0.07], [0.58, 0]);
    at(10, 0.661, [0, 0.03], [0.45, 0]);
  });

  it("orbits slower than a thin disc and has no edge at the innermost stable orbit", () => {
    for (const a of SPINS) {
      const edge = isco(a);
      expect(flowMotion(a, 3 * edge).omega).toBeLessThan(keplerOmega(a, 3 * edge));
      const [below, above] = [0.999, 1.001].map((s) => flowDensity(a, s * edge));
      expect(below / above).toBeCloseTo(1, 1);
    }
  });

  it("brings in the same mass at every radius", () => {
    const rate = (r: number) => r * r * flowDensity(0.9, r) * flowMotion(0.9, r).ur * flowHeight(r);
    expect(rate(30) / rate(3)).toBeCloseTo(1, 10);
  });

  it("gives off light with the known limits: a power 1/3 below, an exponential above", () => {
    // ν I(ν) ∝ ν^(1/3) for ν ≪ ν_c.
    const j = (x: number) => x * thermalSynchrotron(x);
    expect(Math.log(j(2e-7) / j(1e-7)) / Math.LN2).toBeCloseTo(1 / 3, 2);
    // Against the integral that the fit stands for, (1/x) ∫ z² e^−z F(x/z²) dz.
    expect(thermalSynchrotron(1)).toBeCloseTo(byIntegral(1), 1);
    expect(thermalSynchrotron(20) / byIntegral(20)).toBeCloseTo(1, 1);
  });

  it("falls faster and thins out as its settings say, and stays slower than light", () => {
    for (const a of SPINS)
      for (const infall of [0.05, 0.2, 0.5]) {
        const flow = { ...TYPICAL_FLOW, infall, height: 0.1 };
        for (let q = Math.log(horizon(a) * 1.0005); q < 5; q += 0.1)
          for (const c of [0, 0.6, 0.999])
            expect(flowVelocity(a, Math.exp(q), c, flow)[0]).toBeGreaterThan(1);
        // Far out the infall is that share of a fall from rest.
        const r = 1e4;
        expect(flowMotion(a, r, flow).ur / -Math.sqrt(2 / r)).toBeCloseTo(infall, 3);
        expect(flowHeight(r, flow)).toBeCloseTo(0.1, 4);
        expect(flowTable(a, 30e9, flow).every(Number.isFinite)).toBe(true);
      }
  });

  it("is dark far out, where the table of colours ends", () => {
    const flow = { ...TYPICAL_FLOW, feeding: 1e-7 };
    const t = flowTable(0.94, 15e9, flow);
    const [red] = synchrotronTable();
    for (let i = 0; i < FLOW_ROWS; i++)
      if (t[8 * i + 2] < 23.1) expect(80 * t[8 * i + 4] * red).toBeLessThan(1e-6);
  });

  it("fills its table with finite numbers", () => {
    for (const a of SPINS) {
      const t = flowTable(a, 45e9);
      expect(t.length).toBe(FLOW_ROWS * 8);
      expect(t.every(Number.isFinite)).toBe(true);
    }
  });
});

/** F(x) = x ∫_x^∞ K_5/3, with K_ν(y) = ∫ e^(−y cosh t) cosh νt dt, so F = x ∫ e^(−x cosh t) cosh(5t/3) / cosh t dt. */
function F(x: number): number {
  let sum = 0;
  for (let t = 0.0025; t < 12; t += 0.005)
    sum += (0.005 * Math.exp(-x * Math.cosh(t)) * Math.cosh((5 * t) / 3)) / Math.cosh(t);
  return x * sum;
}

function byIntegral(x: number): number {
  let sum = 0;
  for (let z = 0.05; z < 40; z += 0.1) sum += 0.1 * z * z * Math.exp(-z) * F(x / (z * z));
  return sum / x;
}
