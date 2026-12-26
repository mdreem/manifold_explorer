import { seeded } from "../math/random";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { buildQuotient, copies, wrap as wrapQuotient } from "../quotient/quotients";
import { type Mat4, determinant, identity, multiply, transformVec } from "../math/mat4";
import { FLAT } from "../math/space";
import { type Vec4, vec4 } from "../math/vec4";
import { FrameGround, type FramePose, flatFloor, horosphere, parabolic } from "./frame-ground";
import { type Walker, spawnWalker, stepCrowd } from "./ground";

const mink = (a: Vec4, b: Vec4) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] - a[3] * b[3];
const col = (m: Mat4, j: number): Vec4 => vec4(m[4 * j], m[4 * j + 1], m[4 * j + 2], m[4 * j + 3]);
const translationX = (x: number): Mat4 => FLAT.translation(x, 0, 0);
const small = fc.double({ min: -1.5, max: 1.5, noNaN: true });

/** Flat coordinates of a point on (or above) the horosphere centred at ξ. */
function flatCoords(p: Vec4, xi: Vec4): [number, number] {
  const D = -mink(p, xi);
  return [p[0] / D, p[2] / D];
}

describe("horosphere", () => {
  for (const side of ["inside", "outside"] as const) {
    const surf = horosphere({ side, size: 4 });
    const ground = new FrameGround(surf);

    it(`${side}: parabolics are isometries fixing ξ`, () => {
      fc.assert(
        fc.property(small, small, (x, z) => {
          const T = parabolic(surf.xi, vec4(x, 0, z, 0));
          for (let i = 0; i < 4; i++)
            for (let j = 0; j < 4; j++) {
              const want = i === j ? (i === 3 ? -1 : 1) : 0;
              expect(mink(col(T, i), col(T, j))).toBeCloseTo(want, 9);
            }
          const f = transformVec(T, surf.xi);
          for (let k = 0; k < 4; k++) expect(f[k]).toBeCloseTo(surf.xi[k], 9);
        }),
      );
    });

    it(`${side}: walking stays on the ground and moves the flat coordinates by the step`, () => {
      fc.assert(
        fc.property(small, small, small, (a, f, r) => {
          const p = ground.spawn(seeded(Math.round(1000 * (a + 2))));
          const before = flatCoords(col(p.frame, 3), surf.xi);
          ground.walk(p, f * 0.3, r * 0.3);
          const s = surf.settle(p.frame);
          expect(s.h).toBeCloseTo(0, 9);
          const after = flatCoords(col(p.frame, 3), surf.xi);
          // Modulo the lattice: the step length equals the flat distance.
          const d = [0, 1].map((i) => {
            const x = after[i] - before[i];
            return x - 4 * Math.round(x / 4);
          });
          expect(Math.hypot(d[0], d[1])).toBeCloseTo(0.3 * Math.hypot(f, r), 8);
        }),
        { numRuns: 50 },
      );
    });

    it(`${side}: settle undoes the lift`, () => {
      const p = ground.spawn(seeded(5));
      for (const h of [-0.7, 0.2, 1.3]) {
        const s = ground.settle(ground.wrap(ground.bodyFrame({ ...p, h })));
        expect(s.h).toBeCloseTo(h, 9);
        for (let k = 0; k < 16; k++) expect(s.frame[k]).toBeCloseTo(p.frame[k], 8);
      }
    });

    it(`${side}: a closed walk returns to the start with the same heading (flat surface)`, () => {
      const p: FramePose = ground.spawn(seeded(9));
      const start = p.frame.slice();
      for (let i = 0; i < 4; i++) {
        ground.walk(p, 0.37, 0);
        ground.turn(p, Math.PI / 2);
      }
      for (let k = 0; k < 16; k++) expect(p.frame[k]).toBeCloseTo(start[k], 8);
    });

    it(`${side}: up points ${side === "inside" ? "towards" : "away from"} ξ`, () => {
      const p = ground.spawn(seeded(2));
      const up = col(p.frame, 1);
      // Moving along t changes −⟨p, ξ⟩ = e^(−height) at the rate −⟨t, ξ⟩, so ⟨up, ξ⟩ > 0
      // means up points towards ξ.
      expect(Math.sign(mink(up, surf.xi))).toBe(side === "inside" ? 1 : -1);
    });
  }
});

describe("floor of a flat closed universe", () => {
  const L = 3;
  for (const [kind, up] of [
    ["three-torus", 2],
    ["half-turn", 2],
    ["mirror-flip", 1],
  ] as const) {
    const q = buildQuotient(kind, { size: L, p: 2 });
    const near = copies(q, 1.5 * L).map((c) => c.g);
    const ground = new FrameGround(
      flatFloor({ up, size: L, wrap: (m) => wrapQuotient(q, m).moved, near }),
    );

    it(`${kind}: walkers stay on the floor and inside the domain`, () => {
      const p = ground.spawn(seeded(4));
      const rnd = seeded(8);
      for (let i = 0; i < 400; i++) {
        ground.turn(p, (rnd() - 0.5) * 0.6);
        ground.walk(p, 0.2, 0.05);
        const pos = col(p.frame, 3);
        for (let k = 0; k < 3; k++) expect(Math.abs(pos[k])).toBeLessThanOrEqual(L / 2 + 1e-9);
        expect(pos[up]).toBeCloseTo(0, 9);
        expect(p.frame[4 * 1 + up]).toBeCloseTo(1, 9); // up column is the up axis
      }
    });

    it(`${kind}: jumping through the ceiling comes back up through the floor`, () => {
      const p = ground.spawn(seeded(6));
      const body = ground.bodyFrame({ ...p, h: L * 0.7 });
      const back = ground.settle(ground.wrap(body));
      expect(back.h).toBeCloseTo(L * 0.7 - L, 9);
      // Half-turn turns the walker about the vertical, mirror-flip reflects it.
      const det = Math.sign(determinant(back.frame));
      expect(det).toBe(1);
      const heading = col(back.frame, 2);
      const was = col(p.frame, 2);
      const same = heading[0] * was[0] + heading[1] * was[1] + heading[2] * was[2];
      expect(same).toBeCloseTo(kind === "half-turn" ? -1 : 1, 9);
    });
  }

  it("mirror-flip: walking across the twisted face comes back mirrored", () => {
    const q = buildQuotient("mirror-flip", { size: L, p: 2 });
    const near = copies(q, 1.5 * L).map((c) => c.g);
    const ground = new FrameGround(
      flatFloor({ up: 1, size: L, wrap: (m) => wrapQuotient(q, m).moved, near }),
    );
    const p = ground.spawn(seeded(1));
    // At x = 0.4, looking along −z, the direction of the twisted faces.
    p.frame = multiply(translationX(0.4), identity());
    ground.walk(p, L, 0);
    expect(Math.sign(determinant(p.frame))).toBe(-1);
    // x was mirrored: the walker is now at x = −0.4.
    expect(p.frame[12]).toBeCloseTo(-0.4, 9);
  });

  it("the crowd keeps its distance across the faces", () => {
    const q = buildQuotient("three-torus", { size: L, p: 2 });
    const near = copies(q, 1.5 * L).map((c) => c.g);
    const ground = new FrameGround(
      flatFloor({ up: 2, size: L, wrap: (m) => wrapQuotient(q, m).moved, near }),
    );
    const rnd = seeded(3);
    const agents: Walker<FramePose>[] = Array.from({ length: 12 }, () =>
      spawnWalker(ground, rnd, 1.4),
    );
    const params = { R: 1, personal: 0.6 };
    for (let i = 0; i < 120 * 20; i++) stepCrowd(ground, agents, [], params, 1 / 120, rnd);
    let closest = Infinity;
    for (let i = 0; i < agents.length; i++)
      for (let j = i + 1; j < agents.length; j++)
        closest = Math.min(closest, ground.relative(agents[i].pose, agents[j].pose).dist);
    expect(closest).toBeGreaterThan(0.2);
  });
});
