/**
 * How much of its own light the thick gas absorbs, worked out apart from src/bh/flow.ts. Absorption follows from
 * the light by Kirchhoff's law: α = j / B(T), with j_ν = n e² ν I(ν/ν_c) / (2√3 c θ_e²) (Dexter 2016,
 * eqs. A12 and A18). Absolute numbers need a real hole: 10 Suns, fed at 10⁻⁶ of the Eddington rate.
 */
import { describe, expect, it } from "vitest";
import {
  ELECTRON,
  FLOW_RADIUS,
  criticalFrequency,
  flowDensity,
  flowHeight,
  flowMotion,
  flowVelocity,
  thermalSynchrotron,
} from "../../bh/flow";
import { JET_P } from "../../bh/jet";
import { field, horizon, rk4 } from "../../bh/kerr";
import { cameraRays, simAt } from "./gpu-probe";
import { flowOf, spinOf } from "./parts";
import type { BhSim } from "./sim";

// cgs units.
const C = 2.998e10;
const PLANCK = 6.626e-27;
const BOLTZMANN = 1.3807e-16;
const CHARGE = 4.8032e-10;
const PROTON = 1.6726e-24;
/** G M / c² of 10 Suns. */
const LENGTH = 1.477e6;
/** 10⁻⁶ of the Eddington rate, L_Edd / (0.1 c²), in g/s. */
const FEEDING = 1e-6 * 1.4e19;

/** Optical depth of every ray of the camera at the wavelength (nm), from the thinnest up. */
function depths(sim: BhSim, nm: number, feeding = FEEDING): number[] {
  const a = spinOf(sim.k);
  const rp = horizon(a);
  const flow = flowOf(sim.k);
  const hot = sim.k.flowT * 1e9;
  const seen = (C * 1e7) / nm;
  // What falls through a sphere: density ∝ exp(−½ (cos θ / width)²).
  const widthAt = (r: number) => flowHeight(r, flow) * Math.sqrt(Math.PI / 2);
  const area = (2 * Math.PI) ** 1.5 * widthAt(FLOW_RADIUS) * (FLOW_RADIUS * LENGTH) ** 2;
  const density = feeding / (area * -flowMotion(a, FLOW_RADIUS, flow).ur * C * PROTON);
  // The field's energy grows with the density.
  const stronger = Math.sqrt(feeding / FEEDING);
  return cameraRays(sim)
    .map((ray) => {
      let depth = 0;
      let s = ray;
      for (let step = 0; step < 3000; step++) {
        const [, x, y, z, pt, px, py, pz] = s;
        const { r, l } = field(a, x, y, z);
        if (r < rp * 1.01 || r > 79) break;
        const h = 0.02 * r * Math.min(1, Math.abs(r - rp) + 0.1);
        const c = z / r;
        // No gas in the jets' funnel.
        const inGas = (r / rp) ** JET_P * (1 - Math.abs(c)) > 1;
        if (inGas && Math.abs(c) < 4 * widthAt(r)) {
          const [ut, ur, up] = flowVelocity(a, r, c, flow);
          const lz = x * py - y * px;
          const kr =
            l[0] * px + l[1] * py + l[2] * pz + (2 * r * pt + a * lz) / (r * r - 2 * r + a * a);
          const g = 1 / (pt * ut + kr * ur + lz * up);
          const nu = seen / g;
          const t = hot * (r / FLOW_RADIUS) ** -0.84;
          const theta = t / ELECTRON;
          const n = density * flowDensity(a, r, flow) * Math.exp(-0.5 * (c / widthAt(r)) ** 2);
          const light =
            ((n * CHARGE ** 2 * nu) / (2 * Math.sqrt(3) * C * theta * theta)) *
            thermalSynchrotron(nu / (stronger * criticalFrequency(a, r, hot, flow)));
          const black =
            (2 * PLANCK * nu ** 3) / C ** 2 / Math.expm1((PLANCK * nu) / (BOLTZMANN * t));
          depth += ((light / black) * h * LENGTH) / g;
        }
        s = rk4(a, s, h);
      }
      return depth;
    })
    .sort((p, q) => p - q);
}

// Close to the equator, where the way through the gas is longest.
const view = (knobs = {}) =>
  simAt(27.5, (91.6 * Math.PI) / 180, { spin: 0.94, discKind: "thick", fov: 25, ...knobs });
const densest = (all: number[]) => all[all.length - 1];

describe("black hole: the thick gas is see-through", () => {
  it("absorbs little of its light, more in red than in blue", () => {
    const [red, green, blue] = [650, 550, 450].map((nm) => depths(view(), nm));
    expect(green[Math.floor(0.9 * green.length)]).toBeLessThan(0.06);
    expect(densest(red)).toBeLessThan(0.3);
    expect(densest(green)).toBeLessThan(densest(red));
    expect(densest(blue)).toBeLessThan(densest(green));
  });
  for (const flowT of [15, 70, 200])
    it(`also with electrons at ${flowT} billion K`, () => {
      expect(densest(depths(view({ flowT }), 550))).toBeLessThan(0.2);
    });
  it("also when it is as flat as it gets", () => {
    expect(densest(depths(view({ flowHeight: 10 }), 550))).toBeLessThan(0.4);
  });
  it("would be opaque near the hole if it were fed ten times as fast", () => {
    expect(densest(depths(view(), 550, 10 * FEEDING))).toBeGreaterThan(3);
  });
});
