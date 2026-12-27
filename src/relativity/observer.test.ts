import { describe, expect, it } from "vitest";
import { dopplerFactor, restCos } from "../math/boost";
import { type Observer, dopplerSeen, lineAboard, passerBy, restDirection } from "./observer";
import type { V3 } from "./worldline";

/** Something in the axes of the observer's camera, in those of the ship's. */
const inShipAxes = ({ turned }: Observer, v: V3): V3 =>
  [0, 1, 2].map((i) => v[0] * turned[0][i] + v[1] * turned[1][i] + v[2] * turned[2][i]) as never;

describe("a moving observer", () => {
  it("adds velocities as Einstein does", () => {
    const sum = (ship: V3, way: V3, beta: number): V3 => {
      const o = passerBy(ship, way, beta);
      return inShipAxes(o, o.velocity);
    };
    const v = sum([0.5, 0, 0], [1, 0, 0], 0.5);
    expect(v[0]).toBeCloseTo(0.8, 12);
    // Across: the ship's clock slows the other one down, by √(1 − 0.6²).
    const w = sum([0.6, 0, 0], [0, 1, 0], 0.5);
    expect(w[0]).toBeCloseTo(0.6, 12);
    expect(w[1]).toBeCloseTo(0.4, 12);
    expect(Math.hypot(...sum([0.99, 0, 0], [0, 0, 1], 0.99))).toBeLessThan(1);
  });

  it("sees straight ahead what is straight ahead on board, shifted by both motions in turn", () => {
    const ahead: V3 = [0, 0, -1];
    const ship: V3 = [0.8, 0, 0];
    const o = passerBy(ship, ahead, 0.9);
    const from = inShipAxes(o, restDirection(o.velocity, ahead));
    restDirection(ship, ahead).forEach((x, i) => expect(from[i]).toBeCloseTo(x, 12));
    const both = dopplerSeen(ship, ahead) * dopplerFactor(0.9, 1);
    expect(dopplerSeen(o.velocity, ahead)).toBeCloseTo(both, 10);
  });

  it("holds the camera like the ship if there is only one motion, or two along one line", () => {
    for (const { turned } of [
      passerBy([0, 0, 0], [0.6, 0, -0.8], 0.9),
      passerBy([0.4, 0.1, 0], [0, 0, -1], 0),
      passerBy([0, 0, -0.7], [0, 0, -1], 0.9),
    ])
      turned.flat().forEach((x, i) => expect(x).toBeCloseTo(i % 4 === 0 ? 1 : 0, 12));
  });

  it("sees a street that it does not drive along point further across its way", () => {
    const [x, , z] = lineAboard([0.6, 0, 0], [0.8, 0, -0.6]);
    expect(x).toBeCloseTo(0.8 * 0.8, 12);
    expect(z).toBeCloseTo(-0.6, 12);
  });

  it("sees aberration and Doppler shift by the textbook formulas", () => {
    const v: V3 = [0, 0, -0.8];
    for (const c of [-0.9, 0, 0.6, 1]) {
      const seen: V3 = [Math.sqrt(1 - c * c), 0, -c];
      expect(-restDirection(v, seen)[2]).toBeCloseTo(restCos(0.8, c), 12);
      expect(dopplerSeen(v, seen)).toBeCloseTo(dopplerFactor(0.8, c), 12);
    }
  });
});
