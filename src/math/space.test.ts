import { describe, expect, it } from "vitest";
import {
  FLAT,
  HYPERBOLIC,
  SPHERICAL,
  distanceBetween,
  logFromOrigin,
  parseFrame,
  rotationTowards,
  spaceOfCurvature,
} from "./space";
import { identity, multiply } from "./mat4";
import { encodeNumbers } from "../shell/url-state";

describe("logFromOrigin", () => {
  it("inverts exp in all three spaces", () => {
    for (const s of [SPHERICAL, FLAT, HYPERBOLIC]) {
      const v = logFromOrigin(s, s.exp(0.3, -0.7, 1.1));
      expect(v[0]).toBeCloseTo(0.3, 9);
      expect(v[1]).toBeCloseTo(-0.7, 9);
      expect(v[2]).toBeCloseTo(1.1, 9);
    }
  });
});

describe("normalAt", () => {
  it("carries a vector along the geodesic without turning or scaling it", () => {
    for (const d of [0.4, 1.4, 1.7, 2.9]) {
      const [s, c] = [Math.sin(d), Math.cos(d)];
      const [sh, ch] = [Math.sinh(d), Math.cosh(d)];
      const along = SPHERICAL.normalAt(SPHERICAL.exp(d, 0, 0), Float64Array.of(1, 0, 0, 0));
      [c, 0, 0, -s].forEach((x, i) => expect(along[i]).toBeCloseTo(x, 12));
      const away = HYPERBOLIC.normalAt(HYPERBOLIC.exp(d, 0, 0), Float64Array.of(0.6, 0.8, 0, 0));
      [0.6 * ch, 0.8, 0, 0.6 * sh].forEach((x, i) => expect(away[i]).toBeCloseTo(x, 12));
    }
  });
});

describe("distances", () => {
  it("are kept however small, and at the antipode", () => {
    expect(HYPERBOLIC.distanceFromOrigin(HYPERBOLIC.exp(1e-10, 0, 0))).toBeCloseTo(1e-10, 20);
    expect(logFromOrigin(SPHERICAL, Float64Array.of(0, 0, 0, -1))).toEqual([Math.PI, 0, 0]);
  });
});

describe("spaceOfCurvature", () => {
  const a = [2, 0, 0];
  const b = [0, 2, 0];
  const flat = Math.hypot(2, 2);
  it("is flat for tiny K", () => {
    expect(spaceOfCurvature(0).space).toBe(FLAT);
    expect(distanceBetween(spaceOfCurvature(0), a, b)).toBeCloseTo(flat, 9);
  });
  it("approaches flat distances continuously from both sides", () => {
    for (const K of [1e-3, -1e-3]) {
      expect(distanceBetween(spaceOfCurvature(K), a, b)).toBeCloseTo(flat, 2);
    }
  });
  it("brings points together in S³ and pushes them apart in H³", () => {
    expect(distanceBetween(spaceOfCurvature(0.06), a, b)).toBeLessThan(flat);
    expect(distanceBetween(spaceOfCurvature(-0.06), a, b)).toBeGreaterThan(flat);
  });
  it("keeps distances along a ray from the origin in metres", () => {
    for (const K of [0.06, -0.06]) {
      expect(distanceBetween(spaceOfCurvature(K), [0, 0, 0], [0, 0, 3])).toBeCloseTo(3, 9);
    }
  });
});

describe("parseFrame", () => {
  const spaces = [SPHERICAL, FLAT, HYPERBOLIC];
  const asLink = (f: ArrayLike<number>): number[] => encodeNumbers(f).split("_").map(Number);

  it("takes a frame back from a link, in all three spaces and far from the origin", () => {
    let seed = 5;
    const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
    for (const space of spaces)
      for (const far of [0, 0.5, 2, 4]) {
        for (let n = 0; n < 100; n++) {
          const d = [rnd(), rnd(), rnd()];
          const l = Math.hypot(...d) || 1;
          const turn = rotationTowards([rnd(), rnd(), rnd() + 0.01]);
          const f = multiply(
            space.translation((far * d[0]) / l, (far * d[1]) / l, (far * d[2]) / l),
            turn,
          );
          const back = parseFrame(space, asLink(f));
          expect(back).toBeDefined();
          // Six digits of the largest entry, which grows with the distance in H³.
          const size = Math.max(1, ...Array.from(f, Math.abs));
          for (let i = 0; i < 16; i++) expect(Math.abs(back![i] - f[i])).toBeLessThan(5e-3 * size);
        }
      }
  });

  it("refuses numbers that are no frame", () => {
    const one = Array.from(identity());
    for (const space of spaces) {
      expect(parseFrame(space, new Array<number>(16).fill(0))).toBeUndefined();
      expect(parseFrame(space, new Array<number>(16).fill(1))).toBeUndefined();
      expect(
        parseFrame(
          space,
          one.map((x) => 2 * x),
        ),
      ).toBeUndefined();
      // Up along back: the columns span no frame.
      const flat = [...one];
      flat.splice(4, 4, ...one.slice(8, 12));
      expect(parseFrame(space, flat)).toBeUndefined();
      expect(parseFrame(space, one.slice(0, 15))).toBeUndefined();
      expect(
        parseFrame(
          space,
          one.map((x, i) => (i === 3 ? NaN : x)),
        ),
      ).toBeUndefined();
      expect(
        parseFrame(
          space,
          one.map((x, i) => (i === 3 ? Infinity : x)),
        ),
      ).toBeUndefined();
      expect(parseFrame(space, one)).toBeDefined();
    }
  });
});
