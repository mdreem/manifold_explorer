import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { blackbodyRgb, blackbodyTable } from "../bh/blackbody";
import { resolveIncludes } from "../shell/wgsl/include";
import { compute, createBuffer, hasGpu } from "../testing/gpu";
import { lightSnippets } from "./light";
import { type CatalogueStar, readStars, starDirection, starTable } from "./real-stars";
import probe from "./testing/real-stars-probe.wgsl?raw";

type Vec3 = [number, number, number];
/** A pixel that looks along d and covers dx by dy, and the shift g of the light there. */
interface Look {
  d: Vec3;
  dx: Vec3;
  dy: Vec3;
  g: number;
}

const PIXEL = 0.0025;
const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const scaled = (a: readonly number[], s: number) => a.map((c) => c * s) as Vec3;
const unit = (a: readonly number[]) => scaled(a, 1 / Math.sqrt(dot(a, a)));

/** A round pixel, `wide` radians across. */
function look(towards: readonly number[], wide = PIXEL, g = 1): Look {
  const d = unit(towards);
  const a = unit(cross(d, [0.36, 0.48, 0.8]));
  return { d, dx: scaled(a, wide), dy: scaled(cross(d, a), wide), g };
}

const stars = readStars(new Uint8Array(readFileSync("public/stars/hipparcos.bin")).buffer);

/** Luminance of what the shader shows for these looks. */
async function onGpu(sky: readonly CatalogueStar[], looks: readonly Look[]): Promise<number[]> {
  const flat = looks.flatMap(({ d, dx, dy, g }) => [...d, g, ...dx, PIXEL, ...dy, 0]);
  const blackbody = await createBuffer(Float32Array.from(blackbodyTable()), "storage");
  const starts = await createBuffer(new Float32Array(flat), "storage");
  const table = await createBuffer(starTable(sky), "storage");
  const found = await createBuffer(looks.length * 16, "storage");
  const pass = {
    code: resolveIncludes(probe, lightSnippets),
    ...{ entryPoint: "look", bindings: { 1: blackbody, 2: starts, 3: found, 4: table } },
    workgroups: Math.ceil(looks.length / 64),
  };
  const raw = await compute([pass], found);
  for (const b of [blackbody, starts, table, found]) b.destroy();
  return looks.map((_, i) => dot(raw.subarray(4 * i, 4 * i + 3), [0.2126, 0.7152, 0.0722]));
}

const luminance = (t: number) =>
  dot(
    blackbodyRgb(t).map((c) => Math.max(c, 0)),
    [0.2126, 0.7152, 0.0722],
  );

/** A star of magnitude m at the place in the middle of the picture, with the temperature of the Sun. */
const star = (mag: number, temperature = 5800): CatalogueStar => ({
  ra: 1.4,
  dec: 0.3,
  mag,
  temperature,
});

describe.skipIf(!hasGpu)("the sky of real stars", () => {
  it("finds every star that a search through the whole catalogue finds", async () => {
    const directions = stars.map(starDirection);
    // At the faint stars and at bright ones, close to them, and across the edges of the cube's faces.
    const looks = Array.from({ length: 400 }, (_, i) => {
      const [x, y, z] = directions[(i * 7919) % (i % 2 ? stars.length : 3000)];
      const off = PIXEL * (i % 3);
      return look([x + off, y - off, z + off / 2]);
    });
    const atEdge = directions
      .filter((d) => {
        const [, b, c] = d.map(Math.abs).sort((p, q) => p - q);
        return c - b < 0.002;
      })
      .slice(0, 200)
      .map((d) => look(d.map((c, i) => c + (i - 1) * 0.0015)));
    expect(atEdge.length).toBeGreaterThan(50);
    const all = [...looks, ...atEdge];
    const got = await onGpu(stars, all);
    all.forEach(({ d, dx, dy }, i) => {
      let sum = 0;
      stars.forEach(({ mag }, s) => {
        const off = directions[s].map((c, k) => c - d[k]);
        const r2 = (dot(off, dx) ** 2 + dot(off, dy) ** 2) / PIXEL ** 4;
        const bright = mag <= 5;
        if (r2 > (bright ? 36 : 4) || dot(directions[s], d) < 0) return;
        const shape = Math.exp(-2 * r2) + (bright ? 0.05 * Math.exp((-2 * r2) / 9) : 0);
        sum += ((6e-6 * 10 ** (-0.4 * mag)) / (0.25 * PIXEL ** 2)) * shape;
      });
      expect(Math.abs(got[i] - sum)).toBeLessThan(0.02 * sum + 2e-4);
    });
  });

  it("makes a star brighter or fainter as black-body light shifted by g", async () => {
    for (const t of [3500, 5800, 10000]) {
      const at = starDirection(star(6, t));
      const gs = [0.5, 0.8, 1, 1.5, 4];
      const got = await onGpu(
        [star(6, t)],
        gs.map((g) => look(at, PIXEL, g)),
      );
      gs.forEach((g, i) =>
        expect(got[i] / got[2] / (luminance(g * t) / luminance(t))).toBeCloseTo(1, 1),
      );
    }
  });

  it("keeps the light of stars that merge in a pixel", async () => {
    // Pixels all over the sky, so wide that no star of the third grid is told apart, and some that do.
    const n = 3000;
    const spread = Array.from({ length: n }, (_, i) => {
      const z = 1 - (2 * i + 1) / n;
      const phi = i * 2.399963;
      return [Math.sqrt(1 - z * z) * Math.cos(phi), Math.sqrt(1 - z * z) * Math.sin(phi), z];
    });
    const faint = stars.filter((s) => s.mag > 7.5);
    const mean = async (wide: number) =>
      (
        await onGpu(
          faint,
          spread.map((d) => look(d, wide)),
        )
      ).reduce((a, b) => a + b, 0) / n;
    const expected =
      faint.reduce((sum, s) => sum + 6e-6 * 10 ** (-0.4 * s.mag), 0) *
      (2 * Math.PI) *
      (1 / (4 * Math.PI));
    expect((await mean(0.03)) / expected).toBeCloseTo(1, 1);
    expect((await mean(0.01)) / expected).toBeCloseTo(1, 1);
  });
});
