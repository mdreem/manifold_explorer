import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import {
  aberrate,
  boostFrame,
  dopplerFactor,
  dopplerOf,
  lightBoost,
  lorentzFactor,
  restCone,
  restCos,
  speedText,
} from "./boost";
import { dot, metric, staticVelocity, tetrad } from "../bh/kerr";

const minkowski = Float64Array.of(-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
const identity = [
  [1, 0, 0, 0],
  [0, 1, 0, 0],
  [0, 0, 1, 0],
  [0, 0, 0, 1],
];

function expectOrthonormal(g: Float64Array, e: ArrayLike<number>[]): void {
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) {
      const want = i === j ? (i === 0 ? -1 : 1) : 0;
      expect(dot(g, e[i], e[j])).toBeCloseTo(want, 9);
    }
}

describe("boostFrame", () => {
  it("is the identity at β = 0", () => {
    expect(boostFrame(identity, [1, 0, 0], 0).map((v) => Array.from(v))).toEqual(identity);
  });

  it("matches the textbook boost along x", () => {
    const b = 0.6;
    const g = lorentzFactor(b);
    const e = boostFrame(identity, [1, 0, 0], b);
    expect(Array.from(e[0])).toEqual([g, g * b, 0, 0].map((c) => expect.closeTo(c, 12)));
    expect(Array.from(e[1])).toEqual([g * b, g, 0, 0].map((c) => expect.closeTo(c, 12)));
    expect(Array.from(e[2])).toEqual([0, 0, 1, 0]);
  });

  it("keeps a Minkowski frame orthonormal for any direction and speed", () => {
    fc.assert(
      fc.property(
        fc.tuple(fc.double({ min: -1, max: 1 }), fc.double({ min: -1, max: 1 })),
        fc.double({ min: -1, max: 1 }),
        fc.double({ min: -0.99, max: 0.99, noNaN: true }),
        ([x, y], z, b) => {
          fc.pre(Math.hypot(x, y, z) > 1e-3);
          expectOrthonormal(minkowski, boostFrame(identity, [x, y, z], b));
        },
      ),
    );
  });

  it("keeps a Kerr tetrad orthonormal in the Kerr metric", () => {
    const a = 0.9;
    const pos = [0, 7, -3, 2];
    const u = staticVelocity(a, pos[1], pos[2], pos[3]);
    const e = tetrad(a, pos, u, [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ]);
    const boosted = boostFrame(e, [0.3, -0.5, 0.8], 0.9);
    expectOrthonormal(metric(a, pos[1], pos[2], pos[3]), boosted);
  });

  it("gives aberration and Doppler for a ray traced back from the boosted camera", () => {
    // The shaders trace k = −e₀' + d'ⁱ eᵢ' backwards; its spatial part points at the source
    // in the rest frame, and −1/kᵗ is the shift seen/emitted for a source at rest.
    const b = 0.7;
    const e = boostFrame(identity, [0, 0, -1], b); // moving along −z, "forward"
    for (const th of [0, 0.4, 1.2, 2, 3]) {
      const d = [Math.sin(th), 0, -Math.cos(th)]; // seen at θ' from forward
      const k = [0, 1, 2, 3].map(
        (c) => -e[0][c] + d[0] * e[1][c] + d[1] * e[2][c] + d[2] * e[3][c],
      );
      const rest = k.slice(1).map((c) => c / Math.hypot(k[1], k[2], k[3]));
      expect(-rest[2]).toBeCloseTo(restCos(b, Math.cos(th)), 12);
      expect(1 / -k[0]).toBeCloseTo(dopplerFactor(b, Math.cos(th)), 12);
    }
    // Ahead is blue (D > 1), behind is red.
    expect(dopplerFactor(b, 1)).toBeCloseTo(Math.sqrt((1 + b) / (1 - b)), 12);
    expect(dopplerFactor(b, -1)).toBeCloseTo(Math.sqrt((1 - b) / (1 + b)), 12);
  });
});

const direction = fc
  .tuple(
    fc.double({ min: -1, max: 1, noNaN: true }),
    fc.double({ min: -1, max: 1, noNaN: true }),
    fc.double({ min: -1, max: 1, noNaN: true }),
  )
  .filter((v) => Math.hypot(...v) > 0.05)
  .map((v) => v.map((c) => c / Math.hypot(...v)) as [number, number, number]);
const speed = fc.double({ min: -0.99, max: 0.99, noNaN: true });
const dot3 = (a: readonly number[], b: readonly number[]) =>
  a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

describe("light seen by a moving observer", () => {
  it("is the inverse of tracing rays from the boosted camera", () => {
    fc.assert(
      fc.property(direction, direction, speed, (n, d, beta) => {
        const b = lightBoost(n, beta);
        const seen = aberrate(b, d);
        const len = Math.hypot(...seen);
        const cosSeen = dot3(seen, n) / len;
        expect(restCos(beta, cosSeen)).toBeCloseTo(dot3(d, n), 8);
        expect(len).toBeCloseTo(dopplerFactor(beta, cosSeen), 6);
        expect(dopplerOf(b, d)).toBeCloseTo(len, 8);
      }),
    );
  });

  it("maps a cone of view to the cone that holds the same things", () => {
    fc.assert(
      fc.property(
        direction,
        direction,
        direction,
        speed,
        fc.double({ min: 0.1, max: 1.5, noNaN: true }),
        (n, axis, d, beta, angle) => {
          const b = lightBoost(n, beta);
          const seen = aberrate(b, d);
          const inPicture = dot3(seen, axis) / Math.hypot(...seen) - Math.cos(angle);
          fc.pre(Math.abs(inPicture) > 1e-6);
          const cone = restCone(b, { axis, angle });
          expect(dot3(d, cone.axis) > Math.cos(cone.angle)).toBe(inPicture > 0);
        },
      ),
    );
  });
});

describe("speedText", () => {
  it("never claims light speed", () => {
    expect(speedText(1)).toBe("0.00 c");
    expect(speedText(lorentzFactor(0.5))).toBe("0.50 c");
    expect(speedText(20)).toBe("0.998 c (γ 20.0)");
    for (const g of [10, 100, 1e3, 1e4]) expect(speedText(g)).toMatch(/^0\.99/);
  });
});
