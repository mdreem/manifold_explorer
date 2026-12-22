import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { hasGpu } from "../testing/gpu";
import type { Shape } from "./geometry";
import { exactSky } from "./testing/exact";
import { type Setup, TABLE_SIZE, buildTable, lookUp, spread } from "./testing/run";

// Runs the shipped WGSL and compares it with exact rays: the table the compute pass fills, and
// the lookup between its entries.

const dneg: Shape = { kind: "dneg", rho: 1, a: 0.5, m: 0.3 };
const ellis: Shape = { kind: "ellis", rho: 1, a: 0, m: 0 };
const narrow: Shape = { kind: "dneg", rho: 0.2, a: 5, m: 0.3 };

const setups: Record<string, Setup> = {
  "the start": { shape: dneg, l: 6.5 },
  "inside the throat": { shape: dneg, l: 0.2 },
  "the middle of the throat": { shape: dneg, l: 0 },
  "the far side": { shape: dneg, l: -8 },
  "far out": { shape: dneg, l: 300 },
  "an Ellis wormhole": { shape: ellis, l: 6 },
  "just above an Ellis throat": { shape: ellis, l: 0.3 },
  "a sharp mouth": { shape: { ...dneg, m: 0.02 }, l: 6.5 },
  "a heavy wormhole": { shape: { ...dneg, m: 2 }, l: 6.5 },
  "the coarsest steps": { shape: dneg, l: 6.5, stepScale: 0.1 },
  "a long narrow throat": { shape: narrow, l: 7 },
  "a long narrow throat in the finest steps": { shape: narrow, l: 7, stepScale: 0.005 },
  "inside a narrow throat that opens slowly": {
    shape: { ...narrow, a: 0, m: 2 },
    l: 0,
    stepScale: 0.005,
  },
  "inside a long narrow throat": { shape: narrow, l: 3 },
};

/**
 * How far off a sky angle is, as the change in the ray's aim α that would explain it (backward
 * error). Close to the throat's rim a tiny change of aim swings the ray all around the sky, so no
 * fixed error in the sky angle itself is fair; in aim, one tolerance fits every ray, and it
 * compares directly with the size of a pixel (about 1e-3 rad). Infinite on the wrong side.
 */
function aimError(s: Setup, alpha: number, got: { side: number; angle: number }): number {
  const exact = exactSky(s.shape, s.l, alpha);
  if (got.side !== exact.side) return Infinity;
  const h = alpha < 1 ? 1e-7 : -1e-7;
  const next = exactSky(s.shape, s.l, alpha + h);
  const turn = next.side === exact.side ? Math.abs((next.angle - exact.angle) / h) : Infinity;
  return Math.abs(got.angle - exact.angle) / (1 + turn);
}

/** Whether rays within `reach` of α end on different sides: the rim of the throat. */
const atRim = (s: Setup, alpha: number, reach: number) =>
  exactSky(s.shape, s.l, Math.max(alpha - reach, 0)).side !==
  exactSky(s.shape, s.l, Math.min(alpha + reach, Math.PI)).side;

/** The largest error allowed in the table: under a tenth of a pixel. */
const AIM = 1e-4;

async function worstEntry(s: Setup): Promise<{ aim: number; alpha: number }> {
  const table = await buildTable(s);
  const worst = { aim: 0, alpha: 0 };
  table.forEach((entry, i) => {
    const alpha = (Math.PI * i) / (table.length - 1);
    const aim = aimError(s, alpha, entry);
    if (aim <= worst.aim || (aim > AIM && entry.side !== 0 && atRim(s, alpha, AIM))) return;
    Object.assign(worst, { aim, alpha });
  });
  return worst;
}

describe.skipIf(!hasGpu)("the ray table", () => {
  it.each(Object.entries(setups))("holds exact rays from %s", async (_name, s) => {
    const { aim, alpha } = await worstEntry(s);
    expect(aim, `at α = ${alpha}`).toBeLessThan(AIM);
  });

  // Coarse steps can miss a sharp mouth by a pixel or two, which is what that knob trades for
  // speed. Rays must never end in the wrong universe or get stuck, though.
  it.each([
    ["the default steps", 0.02, 2e-4],
    ["the coarsest steps", 0.1, 5e-3],
    ["the finest steps", 0.005, 2e-4],
  ])(
    "holds exact rays for any wormhole, in %s",
    async (_name, stepScale, allowed) => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            kind: fc.constantFrom("ellis" as const, "dneg" as const),
            rho: fc.double({ min: 0.2, max: 5, noNaN: true }),
            a: fc.double({ min: 0, max: 5, noNaN: true }),
            m: fc.double({ min: 0.02, max: 2, noNaN: true }),
          }),
          fc.double({ min: -40, max: 40, noNaN: true }),
          async (shape, l) => {
            const { aim, alpha } = await worstEntry({ shape, l, stepScale, tableSize: 256 });
            expect(aim, `at α = ${alpha}`).toBeLessThan(allowed);
          },
        ),
        { numRuns: 40, seed: 20261222 },
      );
    },
    60_000,
  );
});

describe.skipIf(!hasGpu)("looking up a pixel between two entries", () => {
  it.each(Object.entries(setups))("is right to a small part of a cell from %s", async (_n, s) => {
    const cell = Math.PI / (TABLE_SIZE - 1);
    const rays = Array.from({ length: 3000 }, (_, i) => ({
      alpha: Math.PI * spread(i)[0],
      psi: 0,
    }));
    const errors = (await lookUp(s, rays))
      .map((got, i) => ({ got, alpha: rays[i].alpha }))
      // The cell with the rim in it shows the nearer entry, which may be the other universe.
      .filter(({ alpha }) => !atRim(s, alpha, cell))
      .map(({ got, alpha }) => aimError(s, alpha, got) / cell)
      .sort((a, b) => a - b);
    expect(errors.length).toBeGreaterThan(2900);
    expect(errors[Math.floor(0.99 * errors.length)]).toBeLessThan(0.05);
    expect(errors.at(-1)).toBeLessThan(1);
  });
});
