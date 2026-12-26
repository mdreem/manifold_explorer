import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { V3 } from "../relativity/worldline";
import { type Box, Horizon, boxRound, solidsOf, unhidden } from "./horizon";
import { planBlock } from "./plan";
import { PITCH } from "./street";
import { keepOut } from "./walk";

/** Whether the straight line from the eye to p goes through a box that stands on the ground. */
function blocked(eye: V3, p: V3, b: Box): boolean {
  let [from, to] = [0, 1];
  for (const [e, q, lo, hi] of [
    [eye[0], p[0], b.x0, b.x1],
    [eye[1], p[1], -1, b.top],
    [eye[2], p[2], b.z0, b.z1],
  ]) {
    const d = q - e;
    if (Math.abs(d) < 1e-12) {
      if (e < lo || e > hi) return false;
      continue;
    }
    const [s, t] = [(lo - e) / d, (hi - e) / d];
    from = Math.max(from, Math.min(s, t));
    to = Math.min(to, Math.max(s, t));
  }
  return from < to;
}

const blocks = Array.from({ length: 81 }, (_, n) =>
  planBlock((n % 9) - 4, Math.floor(n / 9) - 4, 8),
);
const houses = blocks.flatMap((b) => solidsOf(b).slice(b.buildings.length > 0 ? 1 : 0));
const place = fc.double({ min: -100, max: 100, noNaN: true });
const eyes = fc
  .tuple(place, fc.oneof(fc.constant(1.65), fc.double({ min: 0.5, max: 120, noNaN: true })), place)
  .map(keepOut);

describe("occlusion horizon", () => {
  it("hides only what a building really stands in front of", () => {
    let hidden = 0;
    fc.assert(
      fc.property(
        eyes,
        fc.array(
          fc.record({
            x: fc.double({ min: -250, max: 250, noNaN: true }),
            z: fc.double({ min: -250, max: 250, noNaN: true }),
            half: fc.double({ min: 0.2, max: 12, noNaN: true }),
            top: fc.double({ min: 0.2, max: 40, noNaN: true }),
          }),
          { minLength: 20, maxLength: 20 },
        ),
        (eye, places) => {
          const things = places.map((p) => ({
            box: boxRound(p.x, p.z, p.half, p.top),
            solids: [] as Box[],
          }));
          const solids = blocks
            .flatMap(solidsOf)
            .map((box) => ({ box, solids: [box] as readonly Box[] }));
          const seen = new Set<unknown>(unhidden(eye, [...solids, ...things]));
          for (const t of things) {
            if (seen.has(t)) continue;
            hidden++;
            const { x0, x1, z0, z1, top } = t.box;
            for (const x of [x0, (x0 + x1) / 2, x1])
              for (const z of [z0, (z0 + z1) / 2, z1])
                for (const y of [0.05, top])
                  expect(houses.some((h) => blocked(eye, [x, y, z], h))).toBe(true);
          }
        },
      ),
      { numRuns: 100 },
    );
    // The test would pass if nothing were ever hidden.
    expect(hidden).toBeGreaterThan(200);
  });

  it("leaves only a small part of the city to someone in a street", () => {
    const eye: V3 = [PITCH / 2, 1.65, 10];
    const cells = blocks.map((b) => ({
      box: boxRound(b.centre[0], b.centre[1], PITCH / 2, 30),
      solids: solidsOf(b),
    }));
    expect(unhidden(eye, cells).length).toBeLessThan(cells.length / 2);
  });

  it("lets you see over a low house, but not over a high one", () => {
    const behind = boxRound(0, -40, 2, 12);
    for (const [top, hidden] of [
      [4, false],
      [30, true],
    ] as const) {
      const horizon = new Horizon([0, 1.65, 0]);
      horizon.add(boxRound(0, -15, 5, top));
      expect(horizon.hides(behind)).toBe(hidden);
      expect(horizon.hides(boxRound(40, 0, 2, 3))).toBe(false);
    }
  });
});
