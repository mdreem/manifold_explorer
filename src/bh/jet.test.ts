import { describe, expect, it } from "vitest";
import {
  corotation,
  fieldLineRate,
  horizonRate,
  jetPower,
  stagnationRadius,
  wallAngle,
  wallEmission,
  wallNorm2,
  wallPlasma,
} from "./jet";
import { horizon } from "./kerr";

const SPINS = [0.1, 0.5, 0.9, 0.94, 0.998];
const radii = (a: number) =>
  Array.from({ length: 60 }, (_, i) => horizon(a) * 1.005 * Math.pow(300, i / 59));

describe("jet: the magnetic field", () => {
  it("turns at a third of the horizon's rate for a slow spin, faster for a fast one", () => {
    expect(fieldLineRate(1e-4) / horizonRate(1e-4)).toBeCloseTo(1 / 3, 6);
    expect(fieldLineRate(0.94) / horizonRate(0.94)).toBeCloseTo(0.427, 3);
  });

  it("meets Znajek's condition on the horizon", () => {
    // For ψ ∝ r^p (1 − cos θ) and the current I = −4πψΩ_F, at the equator:
    // Δ B^φ / B^r = −2 Ω_F Σ = 2 r₊ (Ω_F − Ω_H), with Σ = r₊².
    for (const a of SPINS) {
      const rp = horizon(a);
      const rate = fieldLineRate(a);
      expect(-2 * rate * rp * rp).toBeCloseTo(2 * rp * (rate - horizonRate(a)), 12);
    }
  });

  it("starts at the equator of the horizon and opens as a paraboloid, z ∝ R^1.6", () => {
    expect(wallAngle(0.9, horizon(0.9))).toBeCloseTo(Math.PI / 2, 12);
    const at = (r: number) => {
      const t = wallAngle(0.9, r);
      return [Math.log(r * Math.sin(t)), Math.log(r * Math.cos(t))];
    };
    const [p, q] = [at(1e5), at(1e6)];
    expect((q[1] - p[1]) / (q[0] - p[0])).toBeCloseTo(1.6, 2);
  });
});

describe("jet: the plasma", () => {
  it("has a velocity of length −1, and a field at right angles to it", () => {
    for (const a of SPINS)
      for (const gammaMax of [1.5, 3, Infinity]) {
        const plasma = wallPlasma(a, gammaMax);
        for (const r of radii(a)) {
          const { u, b } = plasma(r);
          const size = u[0] * u[0] + 1; // the terms that cancel near the horizon
          expect(Math.abs(wallNorm2(a, r, u) + 1) / size).toBeLessThan(1e-9);
          expect(Math.abs(wallNorm2(a, r, u, b)) / size).toBeLessThan(1e-9);
          expect(wallNorm2(a, r, b)).toBeGreaterThan(0);
        }
      }
  });

  it("keeps its energy in the frame that turns with the field, if it weighs nothing", () => {
    const a = 0.9;
    const plasma = wallPlasma(a, Infinity);
    const energy = Math.sqrt(corotation(a, stagnationRadius(a)));
    for (const r of radii(a)) {
      const chi: [number, number, number, number] = [1, 0, 0, fieldLineRate(a)];
      expect(-wallNorm2(a, r, plasma(r).u, chi)).toBeCloseTo(energy, 6);
    }
  });

  it("falls in below the stagnation radius and flows out above it, without a jump", () => {
    for (const a of SPINS) {
      const rest = stagnationRadius(a);
      const plasma = wallPlasma(a, 3);
      expect(plasma(rest * 0.9).u[1]).toBeLessThan(0);
      expect(plasma(rest * 1.1).u[1]).toBeGreaterThan(0);
      expect(plasma(rest * 0.99999).gamma).toBeCloseTo(plasma(rest * 1.00001).gamma, 3);
    }
    // Moves in with the spin: computed separately in Python while planning.
    expect(stagnationRadius(0.5)).toBeCloseTo(11.3, 0);
    expect(stagnationRadius(0.94)).toBeCloseTo(4.0, 1);
  });

  it("speeds up as γ ≈ √(1 + (Ω_F R)²) far out, and stays below the ceiling", () => {
    const a = 0.9;
    const r = 100;
    const free = wallPlasma(a, Infinity)(r).gamma;
    const flat = Math.hypot(1, fieldLineRate(a) * r * Math.sin(wallAngle(a, r)));
    expect(free / flat).toBeGreaterThan(0.8);
    expect(free / flat).toBeLessThan(1.05);
    for (const s of SPINS) expect(wallPlasma(s, 3)(1e5).gamma).toBeLessThan(3);
    // Simulated jets reach about 2.3 at 100 M for this spin (Nakamura et al. 2018).
    expect(wallPlasma(a, 3)(r).gamma).toBeGreaterThan(2);
    expect(wallPlasma(a, 3)(r).gamma).toBeLessThan(2.6);
  });
});

describe("jet: power and light", () => {
  it("has no power without spin, and that of simulated jets at a fast one", () => {
    expect(jetPower(0)).toBe(0);
    // Efficiency κ/4π φ² Ω_H² f with κ ≈ 0.05 and the measured flux φ = 47: about 140 %
    // (Tchekhovskoy et al. 2011).
    const efficiency = (0.05 / (4 * Math.PI)) * 47 ** 2 * jetPower(0.99);
    expect(efficiency).toBeGreaterThan(1.2);
    expect(efficiency).toBeLessThan(1.7);
  });

  it("gives off light per length that falls as z^−1.8, as M87's jet does", () => {
    const a = 0.94;
    const light = wallEmission(a, wallPlasma(a, Infinity));
    // The wall's thickness and circumference both grow with R. The fade-out is taken back.
    const perLength = (r: number) =>
      light(r) * Math.exp((r / 150) ** 2) * (r * Math.sin(wallAngle(a, r))) ** 2;
    const slope = Math.log(perLength(100) / perLength(20)) / Math.log(5);
    expect(slope).toBeGreaterThan(-2.0);
    expect(slope).toBeLessThan(-1.6);
  });

  it("shines more the faster the hole spins", () => {
    const at10 = SPINS.map((a) => wallEmission(a, wallPlasma(a, 3))(10));
    for (let i = 1; i < at10.length; i++) expect(at10[i]).toBeGreaterThan(at10[i - 1]);
  });
});
