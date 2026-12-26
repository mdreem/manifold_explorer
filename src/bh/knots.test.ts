import { describe, expect, it } from "vitest";
import { JET_ROWS, jetGrid, jetTable, stagnationRadius, wallPlasma } from "./jet";
import { horizon } from "./kerr";
import { KNOT_COUNT, knotTable, wallPath } from "./knots";

describe("knots: what the jet's plasma carries", () => {
  it("follow the plasma: along its path time and angle grow as its velocity says", () => {
    for (const a of [0.3, 0.94]) {
      const rest = stagnationRadius(a);
      const plasma = wallPlasma(a, 3);
      // Euler's midpoint rule in time, not in the radius.
      let [r, phi] = [2 * rest, 0];
      const h = 0.05;
      const n = 2000;
      for (let i = 0; i < n; i++) {
        const u = plasma(r).u;
        const v = plasma(r + (0.5 * h * u[1]) / u[0]).u;
        r += (h * v[1]) / v[0];
        phi += (h * v[3]) / v[0];
      }
      const [from, to] = wallPath(rest, plasma, [2 * rest, r]);
      expect(to.time - from.time).toBeCloseTo(h * n, 3);
      expect(to.angle - from.angle).toBeCloseTo(phi, 4);
    }
  });

  it("light up above the stagnation radius only, where the plasma flows out", () => {
    const rest = stagnationRadius(0.94);
    const path = wallPath(rest, wallPlasma(0.94, 3), [rest, 1.1 * rest, 1.5 * rest, 3 * rest]);
    expect(path.map((p) => p.lit)).toEqual([0, 0, expect.closeTo(0.42, 1), 1]);
  });

  it("move nearly as fast as light far out, so that they seem faster than it", () => {
    const plasma = wallPlasma(0.94, 3);
    const [p, q] = wallPath(stagnationRadius(0.94), plasma, [100, 140]);
    const v = 40 / (q.time - p.time);
    expect(v).toBeGreaterThan(0.85);
    expect(v).toBeLessThan(1);
    // Seen at an angle i to its motion a thing appears to move at v sin i / (1 − v cos i).
    const i = Math.acos(v);
    expect((v * Math.sin(i)) / (1 - v * Math.cos(i))).toBeGreaterThan(1.5);
  });

  it("come to the shader without gaps in the numbers", () => {
    expect(knotTable()).toHaveLength(4 * KNOT_COUNT);
    for (const a of [0.3, 0.94, 0.998]) {
      const table = jetTable(a, 3);
      expect(table.every(Number.isFinite)).toBe(true);
      // The time still grows in the last row, and is 0 where nothing is lit.
      expect(table[12 * (JET_ROWS - 1) + 9]).toBeGreaterThan(table[12 * (JET_ROWS - 2) + 9]);
      expect(table[9]).toBe(0);
      expect(jetGrid(a)[0]).toBeGreaterThan(Math.log(horizon(a)));
    }
  });
});
