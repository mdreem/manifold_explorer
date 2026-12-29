import { describe, expect, it } from "vitest";
import { gammaOf } from "../relativity/observer";
import type { V3 } from "../relativity/worldline";
import { type Flight, TOP_GAMMA, cameraOf, coast, fly, push, turnTo } from "./flight";
import { type Shape, radius } from "./geometry";

const ELLIS: Shape = { kind: "ellis", rho: 1, a: 0, m: 0.3 };
const DNEG: Shape = { kind: "dneg", rho: 1, a: 0.5, m: 0.3 };
const FORWARD: V3 = [0, 0, -1];

/** Looks along −ℓ, with the picture's z upwards. */
const start = (l: number, velocity: V3 = [0, 0, 0]): Flight => ({
  ship: {
    l,
    n: [1, 0, 0],
    axes: [
      [0, 1, 0],
      [0, 0, 1],
      [1, 0, 0],
    ],
  },
  velocity,
});
const minkowski = (a: ArrayLike<number>, b: ArrayLike<number>) =>
  a[0] * b[0] + a[1] * b[1] + a[2] * b[2] - a[3] * b[3];

describe("real flight", () => {
  it("gains speed as tanh(aτ) and distance as (cosh aτ − 1)/a", () => {
    // Along ℓ, lengths are those of flat space whatever the throat does.
    const [a, time, steps] = [0.3, 8, 480];
    let f = start(6.5);
    for (let i = 0; i < steps; i++) f = fly(DNEG, f, FORWARD, a, time / steps);
    expect(f.velocity[2]).toBeCloseTo(-Math.tanh(a * time), 10);
    expect(6.5 - f.ship.l).toBeCloseTo((Math.cosh(a * time) - 1) / a, 3);
  });

  it("coasts at an even speed and keeps γ·b, the angular momentum", () => {
    let f = start(5, [0.25, 0.1, -0.9]);
    const momentum = ({ ship, velocity }: Flight) => {
      const v = [0, 1, 2].map((i) => ship.axes.reduce((s, x, j) => s + velocity[j] * x[i], 0));
      const vr = v[0] * ship.n[0] + v[1] * ship.n[1] + v[2] * ship.n[2];
      return radius(ELLIS, ship.l)[0] * Math.sqrt(Math.hypot(...v) ** 2 - vr * vr);
    };
    const [speed, before] = [Math.hypot(...f.velocity), momentum(f)];
    for (let i = 0; i < 300; i++) f = coast(ELLIS, f, 1 / 60);
    expect(Math.hypot(...f.velocity)).toBeCloseTo(speed, 12);
    expect(momentum(f)).toBeCloseTo(before, 5);
  });

  it("holds the camera without spin while it is pushed (Fermi–Walker transport)", () => {
    // Every new axis differs from the old one only along the ship's old and new 4-velocities.
    const f = start(5, [0.3, 0.5, -0.6]);
    const [before, after] = [cameraOf(f), cameraOf(push(f, [1, 0, 0], 1e-4))];
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++)
        expect(minkowski(after[i], after[j])).toBeCloseTo(i !== j ? 0 : i ? 1 : -1, 10);
    // The push goes along right, so on board only right mixes with time.
    expect(minkowski(after[0], before[1])).toBeCloseTo(1e-4, 9);
    expect(minkowski(after[1], before[2])).toBeCloseTo(0, 10);
    expect(minkowski(after[2], before[3])).toBeCloseTo(0, 10);
    expect(minkowski(after[3], before[1])).toBeCloseTo(0, 10);
  });

  it("turns the ship by the Thomas–Wigner angle when it is pushed round a corner", () => {
    // Boosts of rapidity w along right, then along up: tan(angle/2) = tanh²(w/2) for a right angle.
    const w = 1.2;
    const f = push(push(start(5), [1, 0, 0], w), [0, 1, 0], w);
    const [right] = f.ship.axes;
    // Right was the picture's y, up its z.
    expect(Math.abs(Math.atan2(right[2], right[1]))).toBeCloseTo(
      2 * Math.atan(Math.tanh(w / 2) ** 2),
      10,
    );
  });

  it("never gets past the top speed, and can always slow down from it", () => {
    let f = start(5);
    for (let i = 0; i < 400; i++) f = push(f, FORWARD, 0.05);
    const top = gammaOf(f.velocity);
    expect(top).toBeLessThanOrEqual(TOP_GAMMA);
    expect(top).toBeGreaterThan(0.9 * TOP_GAMMA);
    expect(gammaOf(push(f, [0, 0, 1], 0.05).velocity)).toBeLessThan(top);
  });

  it("flies on the same way when the ship turns", () => {
    const f = start(5, [0, 0, -0.8]);
    const back = turnTo(f, [
      [0, -1, 0],
      [0, 0, 1],
      [-1, 0, 0],
    ]);
    expect(back.velocity[2]).toBeCloseTo(0.8, 12);
    expect(coast(DNEG, back, 1).ship.l).toBeCloseTo(coast(DNEG, f, 1).ship.l, 12);
  });
});
