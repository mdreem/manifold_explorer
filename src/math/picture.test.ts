import { describe, expect, it } from "vitest";
import { acrossPicture, fromCamera, halfAngle } from "./picture";

const lens = { fovY: Math.PI / 2, aspect: 2 };
const LEVEL = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];

describe("how much a picture shows", () => {
  it("depends on the line through its middle", () => {
    expect(halfAngle(lens)).toBeCloseTo(Math.atan(2), 12);
    expect(halfAngle(lens, 0, 1)).toBeCloseTo(Math.PI / 4, 12);
    // To the corner of a picture twice as wide as high.
    expect(halfAngle(lens, 2, 1)).toBeCloseTo(Math.atan(Math.sqrt(5)), 12);
  });

  it("goes from edge to edge in the plane that you look along", () => {
    const level = acrossPicture(LEVEL, [0, 1, 0], lens, 5);
    level.forEach((d) => expect(d[1]).toBeCloseTo(0, 12));
    expect(level[2][2]).toBeCloseTo(-1, 12);
    expect(Math.abs(level[0][0] / level[0][2])).toBeCloseTo(2, 12);
    const upright = acrossPicture(LEVEL, [1, 0, 0], lens, 5);
    upright.forEach((d) => expect(d[0]).toBeCloseTo(0, 12));
    expect(Math.abs(upright[4][1] / upright[4][2])).toBeCloseTo(1, 12);
  });

  it("keeps the picture's level line if you look straight at the map", () => {
    const across = acrossPicture(LEVEL, [0, 0, 1], lens, 3);
    expect(across[2][1]).toBeCloseTo(0, 12);
    expect(across[2][0]).toBeGreaterThan(0.8);
  });

  it("turns with the camera", () => {
    const turned = [
      [0, 0, 1],
      [0, 1, 0],
      [-1, 0, 0],
    ];
    expect(fromCamera(turned, [0, 0, -1])).toEqual([1, 0, 0]);
  });
});
