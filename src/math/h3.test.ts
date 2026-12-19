import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { determinant, orthogonalityError } from "./mat4";
import * as H3 from "./h3";
import { type Vec4, vec4 } from "./vec4";

const coord = fc.double({ min: -1.5, max: 1.5, noNaN: true });
const spatial = fc.tuple(coord, coord, coord);
const pointArb = spatial.map(([x, y, z]) => H3.exp(H3.ORIGIN, H3.tangentAtOrigin(x, y, z)));
const angle = fc.double({ min: -Math.PI, max: Math.PI, noNaN: true });

function close(a: Vec4, b: Vec4, eps: number): boolean {
  return Math.max(...a.map((x, i) => Math.abs(x - b[i]))) < eps;
}

const isometryArb = fc
  .array(fc.tuple(spatial, fc.integer({ min: 0, max: 2 }), angle), { minLength: 1, maxLength: 5 })
  .map((steps) =>
    steps.reduce(
      (m, [[x, y, z], i, t]) => {
        const a = vec4();
        const b = vec4();
        a[i] = 1;
        b[(i + 1) % 3] = 1;
        const rot = H3.planeRotation(a, b, t);
        return H3.compose(
          H3.compose(m, H3.translation(H3.tangentAtOrigin(x / 2, y / 2, z / 2))),
          rot,
        );
      },
      H3.translation(H3.tangentAtOrigin(0, 0, 0)),
    ),
  );

describe("H³ math", () => {
  it("points lie on the hyperboloid", () => {
    fc.assert(fc.property(pointArb, (p) => Math.abs(H3.mdot(p, p) + 1) < 1e-9 && p[3] > 0));
  });

  it("isometries preserve distance and are in SO⁺(3,1)", () => {
    fc.assert(
      fc.property(isometryArb, pointArb, pointArb, (m, p, q) => {
        const scaleErr = Math.max(1, Math.abs(m[15]) ** 2);
        expect(orthogonalityError(m, H3.SIGNATURE) / scaleErr).toBeLessThan(1e-9);
        expect(determinant(m)).toBeCloseTo(1, 6);
        const d = H3.distance(H3.apply(m, p), H3.apply(m, q));
        return Math.abs(d - H3.distance(p, q)) < 1e-7 * (1 + d);
      }),
    );
  });

  it("inverse undoes an isometry", () => {
    fc.assert(
      fc.property(isometryArb, pointArb, (m, p) =>
        close(H3.apply(H3.inverse(m), H3.apply(m, p)), p, 1e-6 * (1 + Math.abs(m[15]) ** 2)),
      ),
    );
  });

  it("exp ∘ log = id", () => {
    fc.assert(
      fc.property(pointArb, pointArb, (p, q) =>
        close(H3.exp(p, H3.log(p, q)), q, 1e-7 * (1 + q[3])),
      ),
    );
  });

  it("a frame stays in SO⁺(3,1) after 10⁶ random small moves", () => {
    let f = H3.translation(H3.tangentAtOrigin(0, 0, 0)) as H3.H3Isometry;
    let seed = 777;
    const rnd = (): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648 - 0.5;
    };
    const axes = [vec4(1, 0, 0, 0), vec4(0, 1, 0, 0), vec4(0, 0, 1, 0)];
    for (let i = 0; i < 1_000_000; i++) {
      const move = H3.translation(H3.tangentAtOrigin(rnd() * 0.01, rnd() * 0.01, rnd() * 0.01));
      const turn = H3.planeRotation(axes[i % 3], axes[(i + 1) % 3], rnd() * 0.02);
      f = H3.compose(H3.compose(f, move), turn);
      if (i % 64 === 0) f = H3.reorthonormalize(f);
      // Bring the frame back near the origin now and then (a left multiplication, so still a
      // frame), keeping matrix entries ~cosh(d) of order 1.
      if (i % 10_000 === 0) {
        const home = H3.translation(H3.log(H3.ORIGIN, H3.apply(f, H3.ORIGIN)));
        f = H3.compose(H3.inverse(home), f);
      }
    }
    f = H3.reorthonormalize(f);
    expect(orthogonalityError(f, H3.SIGNATURE)).toBeLessThan(1e-9);
    expect(determinant(f)).toBeCloseTo(1, 9);
  }, 60_000);
});
