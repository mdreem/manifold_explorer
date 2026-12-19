import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  type Geom,
  type Vec3,
  connection,
  flow,
  frame,
  inverse,
  mul,
  nilLattice,
  solLattice,
  step,
  transportRate,
  travel,
  wrap,
} from "./geometry";

const GEOMS: Geom[] = ["nil", "sol"];
const small = fc.double({ min: -1.5, max: 1.5, noNaN: true });
const vec = fc.tuple(small, small, small) as fc.Arbitrary<Vec3>;
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The coordinate metric g = (Eᵀ E)⁻¹, E with the frame vectors as columns. */
function metric(g: Geom, p: Vec3): number[][] {
  const f = frame(g, p);
  // Coframe: the inverse of the matrix whose columns are e_i; g = Θᵀ Θ.
  const M = [0, 1, 2].map((r) => [0, 1, 2].map((c) => f[c][r]));
  const inv = invert3(M);
  return [0, 1, 2].map((i) =>
    [0, 1, 2].map((j) => inv[0][i] * inv[0][j] + inv[1][i] * inv[1][j] + inv[2][i] * inv[2][j]),
  );
}

function invert3(m: number[][]): number[][] {
  const [a, b, c] = m[0],
    [d, e, f] = m[1],
    [g, h, i] = m[2];
  const A = e * i - f * h,
    B = -(d * i - f * g),
    C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [
    [A / det, -(b * i - c * h) / det, (b * f - c * e) / det],
    [B / det, (a * i - c * g) / det, -(a * f - c * d) / det],
    [C / det, -(a * h - b * g) / det, (a * e - b * d) / det],
  ];
}

/** Coordinate acceleration −Γ^k_ij v^i v^j from finite differences of the metric. */
function coordAccel(g: Geom, p: Vec3, v: Vec3): Vec3 {
  const h = 1e-5;
  const dg = [0, 1, 2].map((l) => {
    const pp: Vec3 = [...p],
      pm: Vec3 = [...p];
    pp[l] += h;
    pm[l] -= h;
    const a = metric(g, pp),
      b = metric(g, pm);
    return a.map((row, i) => row.map((x, j) => (x - b[i][j]) / (2 * h)));
  });
  const ginv = invert3(metric(g, p));
  const out: Vec3 = [0, 0, 0];
  for (let k = 0; k < 3; k++)
    for (let l = 0; l < 3; l++)
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 3; j++) {
          const G = 0.5 * ginv[k][l] * (dg[i][l][j] + dg[j][l][i] - dg[l][i][j]);
          out[k] -= G * v[i] * v[j];
        }
  return out;
}

describe("Nil and Sol", () => {
  for (const g of GEOMS) {
    it(`${g}: the closed-form flow is the Levi-Civita geodesic equation`, () => {
      const G = connection(g);
      fc.assert(
        fc.property(vec, vec, (p, t) => {
          const { dt } = flow(g, p, t);
          const fromGamma: Vec3 = [0, 0, 0];
          for (let i = 0; i < 3; i++)
            for (let j = 0; j < 3; j++)
              for (let k = 0; k < 3; k++) fromGamma[k] -= G[i][j][k] * t[i] * t[j];
          for (let k = 0; k < 3; k++) expect(dt[k]).toBeCloseTo(fromGamma[k], 10);
        }),
      );
    });

    it(`${g}: geodesics agree with the coordinate Christoffel symbols`, () => {
      fc.assert(
        fc.property(vec, vec, (p, t) => {
          // Coordinate velocity v = Σ t_i e_i(p) and its derivative along the flow.
          const coord = (q: Vec3, s: Vec3): Vec3 => {
            const f = frame(g, q);
            return [0, 1, 2].map((k) => s[0] * f[0][k] + s[1] * f[1][k] + s[2] * f[2][k]) as Vec3;
          };
          const h = 1e-5;
          const fwd = step(g, { p, t, vs: [] }, h);
          const back = step(g, { p, t, vs: [] }, -h);
          const a1 = coord(fwd.p, fwd.t),
            a0 = coord(back.p, back.t);
          const acc = [0, 1, 2].map((k) => (a1[k] - a0[k]) / (2 * h));
          const want = coordAccel(g, p, coord(p, t));
          for (let k = 0; k < 3; k++) expect(acc[k]).toBeCloseTo(want[k], 4);
        }),
        { numRuns: 40 },
      );
    });

    it(`${g}: left translations are isometries (the frame is left-invariant)`, () => {
      fc.assert(
        fc.property(vec, vec, (a, p) => {
          // d(L_a) e_i(p) = e_i(a·p), by finite differences of the group law.
          const h = 1e-6;
          const f = frame(g, p);
          const fa = frame(g, mul(g, a, p));
          for (let i = 0; i < 3; i++) {
            const pp = mul(g, a, [p[0] + h * f[i][0], p[1] + h * f[i][1], p[2] + h * f[i][2]]);
            const pm = mul(g, a, [p[0] - h * f[i][0], p[1] - h * f[i][1], p[2] - h * f[i][2]]);
            for (let k = 0; k < 3; k++) expect((pp[k] - pm[k]) / (2 * h)).toBeCloseTo(fa[i][k], 5);
          }
          const e = mul(g, inverse(g, a), a);
          for (let k = 0; k < 3; k++) expect(e[k]).toBeCloseTo(0, 10);
        }),
      );
    });

    it(`${g}: parallel transport keeps a frame orthonormal and the speed constant`, () => {
      const t: Vec3 = [0.6, -0.48, 0.64];
      const out = travel(
        g,
        { p: [0.2, -0.3, 0.1], t, vs: [[1, 0, 0], [0, 1, 0], [0, 0, 1], t] },
        5,
      );
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 3; j++)
          expect(dot(out.vs[i], out.vs[j])).toBeCloseTo(i === j ? 1 : 0, 8);
      expect(dot(out.t, out.t)).toBeCloseTo(1, 8);
      // The velocity is parallel along its own geodesic.
      for (let k = 0; k < 3; k++) expect(out.vs[3][k]).toBeCloseTo(out.t[k], 8);
      expect(
        transportRate(g, t, t).every((x, k) => Math.abs(x - flow(g, [0, 0, 0], t).dt[k]) < 1e-12),
      ).toBe(true);
    });
  }

  it("wrapping lands in the box by a lattice element", () => {
    for (const lat of [nilLattice(2), solLattice(1.5)]) {
      const g = lat.g;
      fc.assert(
        fc.property(
          fc.tuple(
            fc.double({ min: -9, max: 9, noNaN: true }),
            fc.double({ min: -9, max: 9, noNaN: true }),
            fc.double({ min: -3, max: 3, noNaN: true }),
          ),
          (raw) => {
            const p = raw as Vec3;
            const { p: q } = wrap(lat, p);
            expect(Math.abs(q[2])).toBeLessThanOrEqual(lat.height / 2 + 1e-9);
            const u = lat.inv[0][0] * q[0] + lat.inv[0][1] * q[1];
            const w = lat.inv[1][0] * q[0] + lat.inv[1][1] * q[1];
            expect(Math.abs(u)).toBeLessThanOrEqual(0.5 + 1e-9);
            expect(Math.abs(w)).toBeLessThanOrEqual(0.5 + 1e-9);
            // γ = q·p⁻¹ must be a lattice element: integral xy lattice coordinates, z a
            // multiple of the height (Sol), or the Nil lattice's form.
            const gam = mul(g, q, inverse(g, p));
            if (g === "sol") {
              const k = gam[2] / lat.height;
              expect(Math.abs(k - Math.round(k))).toBeLessThan(1e-6);
              // Strip the z part: (0,0,k)⁻¹·γ is an xy translation in the lattice.
              const xy = mul(g, [0, 0, -gam[2]], gam);
              const a = lat.inv[0][0] * xy[0] + lat.inv[0][1] * xy[1];
              const b = lat.inv[1][0] * xy[0] + lat.inv[1][1] * xy[1];
              expect(Math.abs(a - Math.round(a))).toBeLessThan(1e-6);
              expect(Math.abs(b - Math.round(b))).toBeLessThan(1e-6);
            } else {
              const L = lat.basis[0][0];
              const m = gam[0] / L,
                n = gam[1] / L;
              expect(Math.abs(m - Math.round(m))).toBeLessThan(1e-9);
              expect(Math.abs(n - Math.round(n))).toBeLessThan(1e-9);
              // (mL, nL, z) is in the lattice iff z − mnL²/2 is a multiple of L².
              const k = (gam[2] - (Math.round(m) * Math.round(n) * L * L) / 2) / (L * L);
              expect(Math.abs(k - Math.round(k))).toBeLessThan(1e-6);
            }
          },
        ),
      );
    }
  });

  it("the Sol z-translation maps the xy lattice to itself", () => {
    const lat = solLattice(1);
    const lam = Math.exp(lat.height);
    for (const [m, n] of [
      [1, 0],
      [0, 1],
    ]) {
      const x = lat.basis[0][0] * m + lat.basis[0][1] * n;
      const y = lat.basis[1][0] * m + lat.basis[1][1] * n;
      const [X, Y] = [lam * x, y / lam];
      const a = lat.inv[0][0] * X + lat.inv[0][1] * Y;
      const b = lat.inv[1][0] * X + lat.inv[1][1] * Y;
      expect(Math.abs(a - Math.round(a))).toBeLessThan(1e-9);
      expect(Math.abs(b - Math.round(b))).toBeLessThan(1e-9);
    }
  });
});
