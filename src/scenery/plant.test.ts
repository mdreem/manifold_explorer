import { expect, it } from "vitest";
import { seeded } from "../ground/ground";
import { type Mat4, identity } from "../math/mat4";
import { type Plot, plantHouses, plantTrees } from "./plant";

/** A flat square field, 80 m wide. */
function field(): Plot {
  const rnd = seeded(3);
  return {
    place: () => {
      const m = identity();
      m[12] = 80 * (rnd() - 0.5);
      m[14] = 80 * (rnd() - 0.5);
      return m;
    },
    distance: (a: Mat4, b: Mat4) => Math.hypot(a[12] - b[12], a[14] - b[14]),
  };
}

it("keeps houses apart, and trees and the start out of them", () => {
  const plot = field();
  const start = identity();
  const houses = plantHouses(10, plot, start, seeded(1));
  const trees = plantTrees(100, plot, houses, seeded(2));
  expect(trees).toHaveLength(100);
  houses.forEach((h, i) => {
    expect(plot.distance(h.frame, start)).toBeGreaterThan(8);
    for (const other of houses.slice(i + 1))
      expect(plot.distance(h.frame, other.frame)).toBeGreaterThan(8);
    for (const t of trees) expect(plot.distance(h.frame, t.frame)).toBeGreaterThan(5);
  });
});

it("still plants everything where there is no room", () => {
  const plot: Plot = { place: identity, distance: () => 0 };
  const houses = plantHouses(3, plot, identity(), seeded(1));
  expect(plantTrees(5, plot, houses, seeded(2))).toHaveLength(5);
});
