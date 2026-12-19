import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { determinant, orthogonalityError } from "./mat4";
import * as S3 from "./s3";
import { type Vec4, dot, length, normalize, scale, vec4 } from "./vec4";

const coord = fc.double({ min: -1, max: 1, noNaN: true });
const vec = fc.tuple(coord, coord, coord, coord).map(([x, y, z, w]) => vec4(x, y, z, w));
const pointArb = vec.filter((v) => length(v) > 0.1).map((v) => S3.point(v));
const angle = fc.double({ min: -Math.PI, max: Math.PI, noNaN: true });

function close(a: Vec4, b: Vec4, eps = 1e-9): boolean {
  return Math.max(...a.map((x, i) => Math.abs(x - b[i]))) < eps;
}

/** A random isometry: a product of rotations in random coordinate planes. */
const isometryArb = fc
  .array(fc.tuple(fc.integer({ min: 0, max: 3 }), fc.integer({ min: 0, max: 3 }), angle), {
    minLength: 1,
    maxLength: 8,
  })
  .map((steps) =>
    steps.reduce(
      (m, [i, j, t]) => (i === j ? m : S3.compose(m, S3.axisRotation(i, j, t))),
      S3.axisRotation(0, 3, 0),
    ),
  );

describe("S³ math", () => {
  it("geodesics close after 2π", () => {
    fc.assert(
      fc.property(pointArb, vec, (p, v) => {
        const t = S3.tangent(p, v);
        fc.pre(length(t) > 1e-3);
        const loop = S3.exp(p, scale(normalize(t), 2 * Math.PI) as S3.S3Tangent);
        const half = S3.exp(p, scale(normalize(t), Math.PI) as S3.S3Tangent);
        return close(loop, p) && close(half, scale(p, -1));
      }),
    );
  });

  it("isometries preserve distance", () => {
    fc.assert(
      fc.property(isometryArb, pointArb, pointArb, (m, p, q) => {
        expect(orthogonalityError(m)).toBeLessThan(1e-12);
        const d = S3.distance(S3.apply(m, p), S3.apply(m, q));
        return Math.abs(d - S3.distance(p, q)) < 1e-9;
      }),
    );
  });

  it("exp ∘ log = id away from the antipode", () => {
    fc.assert(
      fc.property(pointArb, pointArb, (p, q) => {
        fc.pre(S3.distance(p, q) < Math.PI - 1e-3);
        return close(S3.exp(p, S3.log(p, q)), q, 1e-8);
      }),
    );
  });

  it("log ∘ exp = id for |v| < π", () => {
    fc.assert(
      fc.property(pointArb, vec, (p, v) => {
        const t = S3.tangent(p, scale(v, 1.4));
        fc.pre(length(t) < Math.PI - 1e-3);
        return close(S3.log(p, S3.exp(p, t)), t, 1e-8);
      }),
    );
  });

  it("translation moves the origin by the tangent's length", () => {
    fc.assert(
      fc.property(coord, coord, coord, (x, y, z) => {
        const v = S3.tangentAtOrigin(x, y, z);
        const p = S3.apply(S3.translation(v), S3.ORIGIN);
        return (
          close(p, S3.exp(S3.ORIGIN, v)) && Math.abs(S3.distance(p, S3.ORIGIN) - length(v)) < 1e-9
        );
      }),
    );
  });

  it("lookAt builds a right-handed frame that looks at the target", () => {
    fc.assert(
      fc.property(pointArb, pointArb, vec, (eye, target, up) => {
        fc.pre(S3.distance(eye, target) > 1e-2 && S3.distance(eye, target) < Math.PI - 1e-2);
        const f = S3.lookAt(eye, target, up);
        const forward = scale(Array.from(f.slice(8, 12)) as unknown as Vec4, -1);
        const dir = normalize(S3.log(eye, target));
        return (
          orthogonalityError(f) < 1e-9 &&
          Math.abs(determinant(f) - 1) < 1e-9 &&
          Math.abs(dot(vec4(...forward), dir) - 1) < 1e-9
        );
      }),
    );
  });

  it("a frame stays in SO(4) after 10⁶ random small moves", () => {
    let f = S3.lookAt(S3.ORIGIN, S3.point(vec4(1, 0, 0, 1)), vec4(0, 1, 0, 0));
    let seed = 12345;
    const rnd = (): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648 - 0.5;
    };
    for (let i = 0; i < 1_000_000; i++) {
      const move = S3.translation(S3.tangentAtOrigin(rnd() * 0.01, rnd() * 0.01, rnd() * 0.01));
      const turn = S3.axisRotation(i % 3, (i + 1) % 3, rnd() * 0.02);
      f = S3.compose(S3.compose(f, move), turn);
      if (i % 64 === 0) f = S3.reorthonormalize(f);
    }
    f = S3.reorthonormalize(f);
    expect(orthogonalityError(f)).toBeLessThan(1e-12);
    expect(determinant(f)).toBeCloseTo(1, 12);
  }, 60_000);

  it("matches gr_raytracer's north stereographic chart", () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 3, noNaN: true }), pointArb, (chi, dirP) => {
        const n = normalize(vec4(dirP[0], dirP[1], dirP[2], 0));
        fc.pre(length(vec4(dirP[0], dirP[1], dirP[2], 0)) > 0.1);
        const p = S3.exp(S3.ORIGIN, scale(n, chi) as S3.S3Tangent);
        const u = S3.toNorthStereographic(p);
        const expected = [0, 1, 2].map((i) => Math.tan(chi / 2) * n[i]);
        const back = S3.fromNorthStereographic(u);
        return (
          u.every((x, i) => Math.abs(x - expected[i]) < 1e-9 * (1 + Math.abs(x))) &&
          close(back, p, 1e-9)
        );
      }),
    );
  });
});
