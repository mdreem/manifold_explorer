import { describe, expect, it } from "vitest";
import { type Axes, cross3, dot3, easeVelocity, inAxes, lookAxes, parseAxes } from "./motion";

const start: Axes = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];

describe("shared flight controller", () => {
  it("keeps the axes orthonormal and right-handed under any look", () => {
    let a = start;
    for (let i = 0; i < 200; i++) a = lookAxes(a, [0.03, -0.02, 0.05]);
    const [r, u, b] = a;
    expect(dot3(r, u)).toBeCloseTo(0, 9);
    expect(dot3(u, b)).toBeCloseTo(0, 9);
    expect(dot3(r, r)).toBeCloseTo(1, 9);
    expect(dot3(cross3(u, b), r)).toBeCloseTo(1, 9);
  });
  it("turns forward towards the right on positive yaw, and up on positive pitch", () => {
    const fwd = (a: Axes) => inAxes(a, [0, 0, 1]);
    expect(fwd(lookAxes(start, [0.1, 0, 0]))[0]).toBeGreaterThan(0);
    expect(fwd(lookAxes(start, [0, 0.1, 0]))[1]).toBeGreaterThan(0);
  });
  it("eases velocity towards the target without overshoot", () => {
    const v = [0, 0, 0];
    for (let i = 0; i < 60; i++) easeVelocity(v, [0, 0, 5], 1 / 60);
    expect(v[2]).toBeGreaterThan(4.9);
    expect(v[2]).toBeLessThanOrEqual(5);
  });
});

describe("axes from a link", () => {
  it("takes an up and a back direction, of any length", () => {
    const axes = parseAxes([0, 2, 0.5], [0, 0, 3])!;
    expect(axes[2]).toEqual([0, 0, 1]);
    expect(axes[1]).toEqual([0, 1, 0]);
    expect(axes[0]).toEqual([1, 0, 0]);
  });

  it("refuses directions that span no axes", () => {
    expect(parseAxes([0, 0, 0], [0, 0, 1])).toBeUndefined();
    expect(parseAxes([0, 1, 0], [0, 0, 0])).toBeUndefined();
    expect(parseAxes([0, 0, 2], [0, 0, 1])).toBeUndefined();
    expect(parseAxes([0, 0, -1], [0, 0, 1])).toBeUndefined();
    expect(parseAxes([0, NaN, 0], [0, 0, 1])).toBeUndefined();
  });
});
