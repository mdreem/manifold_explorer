import { describe, expect, it } from "vitest";
import { hasGpu } from "../testing/gpu";
import type { Shape } from "./geometry";
import { type Ball, type Encounter, meet } from "./testing/ball";
import { type Setup, TABLE_SIZE, lookUp, spread } from "./testing/run";

// The planet as the shipped WGSL finds it from the ray table, against a ball in the wormhole's
// own geometry.

const dneg: Shape = { kind: "dneg", rho: 1, a: 0.5, m: 0.3 };
const ellis: Shape = { kind: "ellis", rho: 1, a: 0, m: 0 };
const long: Shape = { ...dneg, a: 5 };
const heavy: Shape = { ...dneg, m: 2 };

const M = Math.hypot(1, 0.22, 0.12);
const planet = (s: Shape, distance = 12, size = 1.5): Ball => ({
  l: -(s.a + distance),
  m: [1 / M, 0.22 / M, 0.12 / M],
  size,
});

const setups: Record<string, Setup> = {
  "through the throat": { shape: dneg, l: 6.5, object: planet(dneg) },
  "through an Ellis throat": { shape: ellis, l: 6, object: planet(ellis) },
  // PR 76: it was a bell with fins from here.
  "from beyond it, throat behind": { shape: long, l: -22.2331, object: planet(long) },
  "from the mouth, looking out": { shape: long, l: -9.8814, object: planet(long) },
  "near a heavy wormhole": { shape: heavy, l: -20, object: planet(heavy) },
  "large and close": { shape: dneg, l: -22, object: planet(dneg, 12, 5) },
};

interface Aim {
  alpha: number;
  psi: number;
}

/** The angle between two table entries: images thinner than this cannot be resolved. */
const CELL = Math.PI / (TABLE_SIZE - 1);
const apart = (a: number[], b: number[]) => Math.hypot(...a.map((c, i) => c - b[i]));

describe.skipIf(!hasGpu)("the planet", () => {
  it.each(Object.entries(setups))(
    "is an exact ball seen %s",
    async (_name, s) => {
      const ball = s.object!;
      const exactAt = ({ alpha, psi }: Aim): Encounter => {
        const e = meet(s.shape, s.l, alpha, [1, 0, 0], [0, Math.cos(psi), Math.sin(psi)], ball);
        // Finite, so that differences between rays that never come near are 0.
        return { ...e, closest: Math.min(e.closest, 10) };
      };

      const wrong: string[] = [];
      const check = async (rays: Aim[]) => {
        const found = await lookUp(s, rays);
        return rays.map((ray, i) => {
          const exact = exactAt(ray);
          const { normal } = found[i];
          const missed = (normal !== undefined) !== exact.closest < 1;
          const off = normal && exact.normal ? apart(normal, exact.normal) : 0;
          // The outline may be off by 2% of the radius, and the spot where a ray lands by 5%
          // (at the edge, where rays graze the ball, the spot is too sensitive to compare).
          let outline = missed ? Math.abs(exact.closest - 1) - 0.02 : 0;
          let spot = exact.closest < 0.9 ? off - 0.05 : 0;
          if (outline > 0 || spot > 0) {
            // Next to the throat's rim a whole image fits between two entries. Grant what the
            // exact answer changes by from here to an entry away on either side.
            for (const d of [-CELL, CELL]) {
              const alpha = Math.min(Math.max(ray.alpha + d, 0), Math.PI);
              const beside = exactAt({ alpha, psi: ray.psi });
              outline -= Math.abs(beside.closest - exact.closest);
              spot = beside.normal && exact.normal ? spot - apart(beside.normal, exact.normal) : 0;
            }
            if (outline > 0 || spot > 0)
              wrong.push(JSON.stringify({ ...ray, found: normal, ...exact }));
          }
          return { ray, closest: exact.closest };
        });
      };

      // Every image of the planet's centre lies in the plane through it: go all the way round.
      const psi = Math.atan2(ball.m[2], ball.m[1]);
      const n = 2000;
      const slice = await check(
        Array.from({ length: 2 * n }, (_, i) => ({
          alpha: (Math.PI * ((i % n) + 0.5)) / n,
          psi: i < n ? psi : psi + Math.PI,
        })),
      );
      const near = slice.filter((r) => r.closest < 1.2);
      expect(near.filter((r) => r.closest < 1).length).toBeGreaterThan(3);
      // Then off that plane, around each image.
      const around = await check(
        Array.from({ length: 300 }, (_, i) => {
          const [u, v] = spread(i);
          const { ray } = near[Math.floor(u * near.length)];
          return { alpha: ray.alpha, psi: ray.psi + 1.4 * (v - 0.5) };
        }),
      );
      expect(around.some((r) => r.closest < 1)).toBe(true);
      expect(around.some((r) => r.closest > 1)).toBe(true);
      expect(wrong).toEqual([]);
    },
    60_000,
  );

  it("has its air counted once, also from further out", async () => {
    const s = setups["from beyond it, throat behind"];
    const psi = Math.atan2(s.object!.m[2], s.object!.m[1]);
    const rays = Array.from({ length: 4000 }, (_, i) => ({
      alpha: (Math.PI * (i + 0.5)) / 4000,
      psi,
    }));
    const close = (await lookUp(s, rays)).map((r) => r.close);
    expect(close.filter((n) => n === 1).length).toBeGreaterThan(20);
    expect(Math.max(...close)).toBe(1);
  });
});
