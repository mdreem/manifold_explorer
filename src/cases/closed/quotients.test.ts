import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { determinant, identity, multiply, transformVec } from "../../math/mat4";
import { type SpaceId, buildQuotient, copies, outside, wrap } from "./quotients";

const OPTS = { size: 4, p: 5 };
const SPHERICAL: [SpaceId, number, number][] = [
  ["quaternionic", 8, 6],
  ["poincare", 120, 12],
  ["lens", 5, 2],
];

function randomS3(a: number, b: number, c: number, d: number): Float64Array {
  const n = Math.hypot(a, b, c, d) || 1;
  return Float64Array.of(a / n, b / n, c / n, d / n);
}

describe("closed spaces", () => {
  it.each(SPHERICAL)("%s has the right group order and face count", (id, order, faceCount) => {
    const q = buildQuotient(id, OPTS);
    expect(q.order).toBe(order);
    expect(q.faces.length).toBe(faceCount);
    expect(copies(q, Infinity).length).toBe(order);
    // Faces come in glued pairs.
    const pairs = new Map<number, number>();
    for (const f of q.faces) pairs.set(f.pair, (pairs.get(f.pair) ?? 0) + 1);
    for (const n of pairs.values()) expect(n).toBe(2);
  });

  it.each(SPHERICAL)("the copies of the %s domain tile S³", (id) => {
    const q = buildQuotient(id, OPTS);
    const all = copies(q, Infinity);
    const inv = all.map((c) => q.space.inverse(c.g));
    const coord = fc.double({ min: -1, max: 1, noNaN: true });
    fc.assert(
      fc.property(coord, coord, coord, coord, (a, b, c, d) => {
        const x = randomS3(a, b, c, d + 1e-3);
        const inside = inv.filter((m) => outside(q, transformVec(m, x)) <= 1e-9).length;
        // Exactly one copy, more only on a wall.
        return (
          inside >= 1 &&
          (inside === 1 || inv.some((m) => Math.abs(outside(q, transformVec(m, x))) < 1e-6))
        );
      }),
      { numRuns: 300 },
    );
  });

  it.each(["three-torus", "half-turn", "mirror-flip"] as SpaceId[])(
    "%s: copies within reach are distinct cubes, mirror copies flip orientation",
    (id) => {
      const q = buildQuotient(id, OPTS);
      const all = copies(q, 9);
      const centres = new Set(all.map((c) => [12, 13, 14].map((i) => Math.round(c.g[i])).join()));
      expect(centres.size).toBe(all.length);
      // Every cube centre 4·n with |n|² ≤ 5 (within distance 9): 1 + 6 + 12 + 8 + 6 + 24.
      expect(all.length).toBe(57);
      const flips = all.filter((c) => determinant(c.g) < 0).length;
      expect(flips > 0).toBe(id === "mirror-flip");
    },
  );

  it("wraps a frame that left the domain back inside", () => {
    for (const id of [
      "three-torus",
      "half-turn",
      "quaternionic",
      "poincare",
      "lens",
    ] as SpaceId[]) {
      const q = buildQuotient(id, OPTS);
      const step = q.space.curvature === 0 ? [0.9, 0.4, 1.3] : [0.3, 0.2, 0.5];
      let f = identity();
      for (let i = 0; i < 40; i++) {
        f = multiply(f, q.space.translation(step[0] / 4, step[1] / 4, step[2] / 4));
        f = wrap(q, f).frame;
        expect(outside(q, Float64Array.of(f[12], f[13], f[14], f[15]))).toBeLessThan(1e-9);
      }
    }
  });
});

describe("hyperbolic closed spaces", () => {
  it.each(["seifert-weber", "right-angled"] as SpaceId[])(
    "%s: pairings of glued faces are inverse, and the copies tile a ball around the domain",
    (id) => {
      const q = buildQuotient(id, OPTS);
      expect(q.faces.length).toBe(12);
      for (const f of q.faces) {
        // The pairing maps points just outside this face inside the domain.
        const g = f.pairing;
        const back = q.faces.find((h) => {
          const p = multiply(h.pairing, g);
          return p.every((v, i) => Math.abs(v - (i % 5 === 0 ? 1 : 0)) < 1e-9);
        });
        expect(back).toBeDefined();
        expect(determinant(g) > 0).toBe(id === "seifert-weber");
      }
      const all = copies(q, 4.2, 50000);
      const inv = all.map((c) => q.space.inverse(c.g));
      const coord = fc.double({ min: -1, max: 1, noNaN: true });
      fc.assert(
        fc.property(coord, coord, coord, (a, b, c) => {
          const x = q.space.exp(a, b, c);
          // Exactly one copy contains a random point: the copies cover without overlapping.
          const inside = inv.filter((m) => outside(q, transformVec(m, x)) <= 1e-9).length;
          return inside === 1;
        }),
        { numRuns: 200 },
      );
    },
    60_000,
  );
});
