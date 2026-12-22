import { describe, expect, it } from "vitest";
import { type Shape, radius, trace } from "./geometry";
import { exactSky } from "./testing/exact";

const ellis: Shape = { kind: "ellis", rho: 1, a: 0, m: 0 };
const dneg: Shape = { kind: "dneg", rho: 1, a: 0.5, m: 0.3 };

/** The complete elliptic integral K(k), by the arithmetic–geometric mean. */
function ellipticK(k: number): number {
  let a = 1;
  let g = Math.sqrt(1 - k * k);
  for (let i = 0; i < 40; i++) [a, g] = [(a + g) / 2, Math.sqrt(a * g)];
  return Math.PI / (2 * a);
}

// The reference the ray table is tested against (table.gpu.test.ts) is itself tested here,
// against closed forms and against the ray tracer.
describe("exact sky angles", () => {
  it("are elliptic integrals from the Ellis throat: φ = (b/ρ) K(b/ρ)", () => {
    for (const b of [0.1, 0.5, 0.9, 0.999, 0.999999])
      expect(exactSky(ellis, 0, Math.asin(b)).angle).toBeCloseTo(b * ellipticK(b), 9);
  });

  it("are 2 K(ρ/b) all the way past an Ellis throat", () => {
    const l0 = 1000;
    for (const b of [1.0001, 1.5, 5]) {
      const alpha = Math.PI - Math.asin(b / radius(ellis, l0)[0]);
      const { side, angle } = exactSky(ellis, l0, alpha);
      expect(side).toBe(1);
      // The start is not quite at infinity: that end of the sweep is short by b/ℓ₀.
      expect(angle + b / l0).toBeCloseTo(2 * ellipticK(1 / b), 7);
    }
  });

  it("agree with the ray tracer at small steps", () => {
    for (const s of [ellis, dneg])
      for (const l of [6.5, 0.7, 0.2, -3, -8])
        for (const alpha of [0.3, 1, 1.5, 1.6, 2.2, 2.6, 3]) {
          const exact = exactSky(s, l, alpha);
          const traced = trace(s, l, alpha, { scale: 0.005, maxSteps: 1e5 });
          expect(traced.side).toBe(exact.side);
          // `trace` stops 400 throat radii out, where Dneg still bends rays by about 1e-5.
          expect(Math.abs(traced.angle - exact.angle)).toBeLessThan(2e-5);
        }
  });
});
