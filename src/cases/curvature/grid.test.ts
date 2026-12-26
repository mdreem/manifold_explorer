import { describe, expect, it } from "vitest";
import { transformVec } from "../../math/mat4";
import { spaceOfCurvature } from "../../math/space";
import { vec4 } from "../../math/vec4";
import { CELLS, SPACING, layOutGrid } from "./grid";
import { curvatureOf } from "./pose";

const ORIGIN = vec4(0, 0, 0, 1);
const FULL = (2 * CELLS + 1) ** 3;

describe("the grid in a curved space", () => {
  for (const kappa of [-1, -0.3, 0, 0.1])
    it(`κ = ${kappa}: every ball is as far from the centre as in flat space`, () => {
      const s = spaceOfCurvature(curvatureOf(kappa));
      const { places, centre } = layOutGrid(s, 0.08);
      const metres = places.map(
        (m) => s.space.distanceFromOrigin(transformVec(m, ORIGIN)) * s.unit,
      );
      const flat: number[] = [];
      for (let i = -CELLS; i <= CELLS; i++)
        for (let j = -CELLS; j <= CELLS; j++)
          for (let k = -CELLS; k <= CELLS; k++) flat.push(SPACING * Math.hypot(i, j, k));
      expect(metres).toHaveLength(FULL);
      metres.forEach((d, i) => expect(d).toBeCloseTo(flat[i], 5));
      expect(centre).toBe((FULL - 1) / 2);
    });

  it("leaves out what would lie beyond the antipode", () => {
    const { places } = layOutGrid(spaceOfCurvature(1 / 2.5 ** 2), 0.08);
    expect(places.length).toBeLessThan(FULL);
    expect(places.length).toBeGreaterThan(1);
  });
});
