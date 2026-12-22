import { describe, expect, it } from "vitest";
import { type Shape, type Ship, move, radius, rotateAbout, trace } from "./geometry";

const ellis: Shape = { kind: "ellis", rho: 1, a: 0, m: 0 };
const dneg: Shape = { kind: "dneg", rho: 1, a: 0.5, m: 0.3 };

type Vec3 = [number, number, number];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

describe("wormhole shapes", () => {
  it("r′ matches finite differences and the throat is the narrowest place", () => {
    for (const s of [ellis, dneg]) {
      for (const l of [-7, -1.3, -0.2, 0.3, 0.9, 2.5, 40]) {
        const h = 1e-5;
        const fd = (radius(s, l + h)[0] - radius(s, l - h)[0]) / (2 * h);
        expect(radius(s, l)[1]).toBeCloseTo(fd, 5);
        expect(radius(s, l)[0]).toBeGreaterThanOrEqual(s.rho);
      }
      expect(radius(s, 0)[0]).toBe(s.rho);
      // Far out the space is flat: r′ → ±1.
      expect(radius(s, 1e6)[1]).toBeCloseTo(1, 3);
    }
  });
});

describe("rays", () => {
  it("conserve the impact parameter b = r sin α", () => {
    const t = trace(dneg, 6, 2.6, { keepPath: true });
    const b0 = radius(dneg, 6)[0] * Math.sin(2.6);
    for (const y of t.path!) expect(radius(dneg, y.l)[0] * Math.sin(y.alpha)).toBeCloseTo(b0, 5);
  });

  it("cross the Ellis throat exactly when b < ρ (its photon sphere is the throat)", () => {
    const l0 = 30;
    const r0 = radius(ellis, l0)[0];
    for (const [b, side] of [
      [0.95, -1],
      [1.05, 1],
    ]) {
      const alpha = Math.PI - Math.asin(b / r0); // heading inwards
      expect(trace(ellis, l0, alpha).side).toBe(side);
    }
  });

  it("bend by πρ²/4b² far from an Ellis throat", () => {
    const l0 = 2000;
    const b = 20;
    const alpha = Math.PI - Math.asin(b / radius(ellis, l0)[0]);
    const t = trace(ellis, l0, alpha, { scale: 0.005, stopAt: 2000 });
    expect(t.side).toBe(1);
    // Undeflected, the final heading equals the initial one.
    const bend = Math.abs(t.angle - alpha);
    expect(bend).toBeCloseTo(Math.PI / (4 * b * b), 4);
  });

  it("go straight through radially", () => {
    const t = trace(dneg, 5, Math.PI);
    expect(t.side).toBe(-1);
    expect(t.angle).toBeCloseTo(0, 6);
  });
});

describe("ship", () => {
  it("keeps its frame orthonormal and its velocity on the geodesic", () => {
    const ship = {
      l: 4,
      n: [1, 0, 0] as Vec3,
      axes: [
        [0, 1, 0],
        [0, 0, 1],
        [1, 0, 0],
      ] as [Vec3, Vec3, Vec3],
    };
    const v: Vec3 = [-Math.cos(0.4), Math.sin(0.4) * 0.6, Math.sin(0.4) * 0.8];
    const out = move(dneg, ship, v, 6);
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++)
        expect(dot(out.axes[i], out.axes[j])).toBeCloseTo(i === j ? 1 : 0, 9);
    // Carry v along with the frame: it must keep the impact parameter with the new n.
    const tangential: Vec3 = [0, 0.6, 0.8];
    const axis: Vec3 = [0, -0.8, 0.6]; // n × t
    const after = move(dneg, { ...ship, axes: [v, tangential, axis] }, v, 6);
    const heading = Math.acos(Math.max(-1, Math.min(1, dot(after.axes[0], after.n))));
    // The heading from the ray equations, integrated the same distance.
    const b = radius(dneg, 4)[0] * Math.sin(0.4);
    expect(radius(dneg, after.l)[0] * Math.sin(heading)).toBeCloseTo(b, 6);
    expect(dot(after.axes[2], axis)).toBeCloseTo(1, 9);
    expect(after.l).toBeLessThan(4);
  });

  it("stays at a unit direction on a flight through a long throat", () => {
    const long: Shape = { kind: "dneg", rho: 1, a: 5, m: 0.3 };
    const tilt = 1e-3;
    const back: Vec3 = [Math.cos(tilt), Math.sin(tilt), 0];
    let ship: Ship = {
      l: 11,
      n: [1, 0, 0],
      axes: [[-Math.sin(tilt), Math.cos(tilt), 0], [0, 0, 1], back],
    };
    // Straight ahead in small steps, as the app flies: rounding errors must not build up.
    for (let i = 0; i < 2000 && ship.l > -10; i++) {
      const [x, y, z] = ship.axes[2];
      ship = move(long, ship, [-x, -y, -z], 1 / 60);
    }
    expect(ship.l).toBeLessThan(-9.9);
    expect(Math.hypot(...ship.n)).toBeCloseTo(1, 12);
    for (const a of ship.axes) expect(Math.hypot(...a)).toBeCloseTo(1, 10);
  });

  it("does not turn in flat space", () => {
    const ship = {
      l: 1e6,
      n: [0, 0, 1] as Vec3,
      axes: [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ] as [Vec3, Vec3, Vec3],
    };
    const out = move(ellis, ship, [1, 0, 0], 10);
    expect(dot(out.axes[0], [1, 0, 0])).toBeCloseTo(1, 9);
    expect(rotateAbout([1, 0, 0], [0, 0, 1], Math.PI / 2)[1]).toBeCloseTo(1, 12);
  });
});
