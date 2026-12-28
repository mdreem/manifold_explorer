import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  type Falling,
  type Pair,
  type Vec3,
  fall,
  gammaOfW,
  nearest,
  pairOf,
  potential,
  push,
  rayFrom,
  step,
  trace,
  trapRadius,
} from "./geometry";

const number = (min: number, max: number) => fc.double({ min, max, noNaN: true });
const pairs = fc
  .tuple(number(0.3, 3), number(0.3, 3), number(0.3, 8))
  .map(([m1, m2, apart]) => pairOf(m1, m2, apart));
const ways = fc
  .tuple(number(-1, 1), number(-1, 1), number(-1, 1))
  .filter((v) => Math.hypot(...v) > 0.1);

const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Angular momentum about the line through both holes: p_φ in Shipley & Dolan 2016. */
const about = (at: Vec3, p: Vec3) => at[1] * p[2] - at[2] * p[1];

describe("two holes at rest", () => {
  it("have the slope that belongs to U", () => {
    fc.assert(
      fc.property(pairs, ways, (pair, way) => {
        const at = way.map((x) => 3 * x) as Vec3;
        const { distance } = nearest(pair, at);
        if (distance < 0.2) return;
        const { slope } = potential(pair, at);
        const h = 1e-5;
        slope.forEach((s, i) => {
          const [more, less] = [h, -h].map(
            (d) => potential(pair, at.map((x, j) => x + (i === j ? d : 0)) as Vec3).u,
          );
          expect(s).toBeCloseTo((more - less) / (2 * h), 3);
        });
      }),
    );
  });

  it("are one hole when they are in the same place", () => {
    const [one, none] = pairOf(1, 2, 0);
    expect(one).toEqual({ at: [0, 0, 0], mass: 3, trap: 3 });
    expect(none.mass).toBe(0);
    expect(trapRadius(1, 1, 1e6)).toBeCloseTo(1, 4);
  });
});

describe("light", () => {
  /** What an observer 1000 M away sees at an impact parameter b, in the plane across the axis. */
  const seen = (pair: Pair, b: number, side: Vec3) =>
    trace(pair, rayFrom(pair, [0, -1000, 0], [0, 1000, 0].map((x, i) => x + b * side[i]) as Vec3));

  it("falls into a single hole from within 4 M, as for the Reissner–Nordström hole of largest charge", () => {
    const pair = pairOf(1, 1, 0);
    // For someone 1000 M away this is b U² = 4 (m₁ + m₂), with U = 1.002.
    expect(seen(pair, 7.96, [1, 0, 0]).fate).toBe(0);
    expect(seen(pair, 7.98, [1, 0, 0]).fate).toBe("sky");
  });

  it("bends by 4 M / b far away", () => {
    const b = 2000;
    const pair = pairOf(1, 1, 2);
    const { sky } = trace(pair, rayFrom(pair, [b, -1e6, 0], [0, 1, 0]));
    expect(Math.atan2(-sky[0], sky[1]) / ((4 * 2) / b)).toBeCloseTo(1, 2);
  });

  it("keeps |x′| = U² and its spin about the axis", () => {
    fc.assert(
      fc.property(pairs, ways, (pair, way) => {
        let y = rayFrom(pair, [1, -9, 2], way);
        const before = about(y.at, y.p);
        for (let i = 0; i < 300; i++) {
          const { distance } = nearest(pair, y.at);
          if (distance < 0.05) break;
          y = step(pair, y, (0.02 * distance) / Math.hypot(...y.p));
        }
        const { u } = potential(pair, y.at);
        expect(Math.hypot(...y.p) / (u * u)).toBeCloseTo(1, 4);
        expect(about(y.at, y.p)).toBeCloseTo(before, 4);
      }),
    );
  });

  it("circles between the holes where Shipley & Dolan 2016 have it, for a = 1", () => {
    const pair = pairOf(1, 1, 1);
    // R = 1, so ρ = √3/2 (their appendix B), and p_φ = 7.79423 (figure 13).
    const rho = Math.sqrt(0.75);
    let y = rayFrom(pair, [0, rho, 0], [0, 0, 1]);
    expect(about(y.at, y.p)).toBeCloseTo(7.79423, 5);
    // This orbit is stable.
    for (let i = 0; i < 2000; i++) y = step(pair, y, 0.02 / 9);
    expect(Math.hypot(y.at[1], y.at[2])).toBeCloseTo(rho, 5);
    expect(y.at[0]).toBeCloseTo(0, 9);
  });

  it.each([
    [2, 65, 5.92214],
    [1, 90, 7.69421],
    [0.5, 90, 7.93511],
  ])("reaches the holes up to the p_φ of their figure 13, for a = %d", (apart, degrees, most) => {
    // Rays with this spin about the axis, side by side. They come from an angle to it from which some get in.
    const pair = pairOf(1, 1, apart);
    const [c, s] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
    const falls = (spin: number) => {
      for (let x = -4; x < 4; x += 0.01) {
        const at: Vec3 = [-100 * c + x * s, -100 * s - x * c, 0];
        const up = -spin / (at[1] * potential(pair, at).u ** 2);
        const on = Math.sqrt(1 - up * up);
        const ray = rayFrom(pair, at, [c * on, s * on, up]);
        expect(Math.abs(about(ray.at, ray.p))).toBeCloseTo(spin, 6);
        if (typeof trace(pair, ray, { scale: 0.1 }).fate === "number") return true;
      }
      return false;
    };
    expect(falls(most - 0.05)).toBe(true);
    expect(falls(most + 0.003)).toBe(false);
  });

  it("never comes back from within the trap radius once it goes in", () => {
    fc.assert(
      fc.property(pairs, fc.boolean(), ways, ways, (pair, second, place, way) => {
        const hole = pair[second ? 1 : 0];
        const size = Math.hypot(...place);
        const at = hole.at.map((x, i) => x + (0.999 * hole.trap * place[i]) / size) as Vec3;
        const inward = dot(minus(at, hole.at), way) > 0 ? (way.map((x) => -x) as Vec3) : way;
        let y = rayFrom(pair, at, inward);
        let before = hole.trap;
        for (let i = 0; i < 200; i++) {
          const r = Math.hypot(...minus(y.at, hole.at));
          expect(r).toBeLessThan(before * (1 + 1e-6));
          before = r;
          y = step(pair, y, (0.02 * r) / Math.hypot(...y.p));
        }
      }),
    );
  });

  it("falls into the mirrored hole when it comes from the mirrored side", () => {
    const pair = pairOf(1, 1, 2);
    for (let i = 0; i < 60; i++) {
      const way: Vec3 = [(i - 30.5) / 60, 1, 0.05];
      const [here, there] = [way, [-way[0], way[1], way[2]] as Vec3].map(
        (w) => trace(pair, rayFrom(pair, [0, -15, 0], w)).fate,
      );
      expect(there).toBe(typeof here === "number" ? 1 - here : here);
    }
  });
});

describe("falling", () => {
  const energy = (pair: Pair, { at, w }: Falling, charge: number) =>
    (gammaOfW(w) - charge) / potential(pair, at).u;

  it("does not happen to what is charged as much as the holes", () => {
    const pair = pairOf(1, 2, 3);
    let y: Falling = { at: [1, 2, 0.5], w: [0, 0, 0] };
    for (let i = 0; i < 100; i++) y = fall(pair, y, 1, 0.1);
    expect(y).toEqual({ at: [1, 2, 0.5], w: [0, 0, 0] });
  });

  it("starts with the pull of the masses, less the push of the charges", () => {
    const pair = pairOf(1, 1, 2);
    for (const charge of [0, 0.5]) {
      const { w } = fall(pair, { at: [0, -1000, 0], w: [0, 0, 0] }, charge, 1);
      expect(w[1] / ((1 - charge) * 2e-6)).toBeCloseTo(1, 1);
    }
  });

  it("keeps the energy and the spin about the axis", () => {
    fc.assert(
      fc.property(pairs, ways, number(0, 1), (pair, w, charge) => {
        const start: Falling = { at: [0, -8, 1], w: w.map((x) => 0.3 * x) as Vec3 };
        let y = start;
        const spin = ({ at, w }: Falling) => about(at, w) * potential(pair, at).u;
        for (let i = 0; i < 400; i++) {
          const { distance } = nearest(pair, y.at);
          if (distance < 0.05) break;
          y = fall(pair, y, charge, (0.02 * distance) / gammaOfW(y.w));
        }
        expect(energy(pair, y, charge)).toBeCloseTo(energy(pair, start, charge), 8);
        expect(spin(y)).toBeCloseTo(spin(start), 4);
      }),
    );
  });

  it("goes like light when it is very fast", () => {
    const pair = pairOf(1, 1, 2);
    let y: Falling = { at: [9, -6, 0], w: [0, 1e4, 0] };
    let ray = rayFrom(pair, y.at, y.w);
    const { u } = potential(pair, y.at);
    // An energy of 1e4/u makes own time run that much slower than the ray's parameter times U².
    for (let i = 0; i < 4000; i++) {
      const h = 0.002;
      ray = step(pair, ray, h);
      y = fall(pair, y, 0, (h * potential(pair, y.at).u ** 2 * u) / 1e4);
    }
    const [a, b] = [ray.p, y.w].map((v) => v.map((x) => x / Math.hypot(...v)));
    a.forEach((x, i) => expect(x).toBeCloseTo(b[i], 2));
  });

  it("adds velocities as it should when pushed", () => {
    // From rest and then along the way: rapidities add.
    let w: Vec3 = [0, 0, 0];
    for (let i = 0; i < 1000; i++) w = push(w, [0.002, 0, 0]);
    expect(w[0]).toBeCloseTo(Math.sinh(2), 1);
    // Across the way the velocity (times γ) changes by just the push.
    expect(push([3, 0, 0], [0, 0.01, 0])).toEqual([3, 0.01, 0]);
  });
});
