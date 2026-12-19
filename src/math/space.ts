import * as H3 from "./h3";
import { type Mat4, column, determinant, fromColumns, identity } from "./mat4";
import * as S3 from "./s3";
import { type Vec4, add, normalize, orthogonalize, scale, vec4 } from "./vec4";

/**
 * The three constant-curvature spaces behind one interface, in the projective models the
 * renderer uses (see render/curved/wgsl/s3-project.wgsl). Lengths are in units of the
 * curvature radius; E³ uses its own unit. The origin is e_w = (0, 0, 0, 1) in all three, and
 * isometries are 4×4 matrices: SO(4) for S³, rigid affine maps for E³, SO⁺(3,1) for H³.
 */
export interface Space {
  readonly curvature: 1 | 0 | -1;
  /** The point at distance |v| from the origin in direction v (the exponential map there). */
  exp(x: number, y: number, z: number): Vec4;
  /** The tangent vector n at the origin carried to exp(x, y, z) along the geodesic. */
  normalAt(p: Vec4, n: Vec4): Vec4;
  /** The isometry sliding the origin along (x, y, z) at the origin. */
  translation(x: number, y: number, z: number): Mat4;
  inverse(m: Mat4): Mat4;
  /** Undoes rounding drift in a frame (columns right, up, back, position). */
  reorthonormalize(m: Mat4): Mat4;
  /** The midpoint of the geodesic segment between two points. */
  midpoint(a: Vec4, b: Vec4): Vec4;
  /** Geodesic distance of a point from the origin. */
  distanceFromOrigin(p: Vec4): number;
}

export const SPHERICAL: Space = {
  curvature: 1,
  exp(x, y, z) {
    return S3.exp(S3.ORIGIN, S3.tangentAtOrigin(x, y, z));
  },
  normalAt(p, n) {
    return normalize(orthogonalize(n, p));
  },
  translation(x, y, z) {
    return S3.translation(S3.tangentAtOrigin(x, y, z));
  },
  inverse: (m) => S3.inverse(m as S3.S3Isometry),
  reorthonormalize: (m) => S3.reorthonormalize(m),
  midpoint: (a, b) => normalize(add(a, b)),
  distanceFromOrigin: (p) => Math.atan2(Math.hypot(p[0], p[1], p[2]), p[3]),
};

export const FLAT: Space = {
  curvature: 0,
  exp: (x, y, z) => vec4(x, y, z, 1),
  normalAt: (_p, n) => vec4(n[0], n[1], n[2], 0),
  translation(x, y, z) {
    const m = identity();
    m[12] = x;
    m[13] = y;
    m[14] = z;
    return m;
  },
  inverse(m) {
    // [Q t; 0 1]⁻¹ = [Qᵀ −Qᵀt; 0 1]
    const r = identity();
    for (let c = 0; c < 3; c++) for (let row = 0; row < 3; row++) r[4 * c + row] = m[4 * row + c];
    for (let row = 0; row < 3; row++)
      r[12 + row] = -(r[row] * m[12] + r[4 + row] * m[13] + r[8 + row] * m[14]);
    return r;
  },
  reorthonormalize(m) {
    const xyz = (v: Vec4): Vec4 => vec4(v[0], v[1], v[2], 0);
    const b = normalize(xyz(column(m, 2)));
    const u = normalize(orthogonalize(xyz(column(m, 1)), b));
    let r = normalize(orthogonalize(xyz(column(m, 0)), b, u));
    const p = column(m, 3);
    p[3] = 1;
    const f = fromColumns(r, u, b, p);
    if (determinant(f) < 0) r = scale(r, -1);
    return fromColumns(r, u, b, p);
  },
  midpoint: (a, b) => scale(add(a, b), 0.5),
  distanceFromOrigin: (p) => Math.hypot(p[0], p[1], p[2]) / p[3],
};

export const HYPERBOLIC: Space = {
  curvature: -1,
  exp(x, y, z) {
    return H3.exp(H3.ORIGIN, H3.tangentAtOrigin(x, y, z));
  },
  normalAt(p, n) {
    return H3.tangent(p as H3.H3Point, n);
  },
  translation(x, y, z) {
    return H3.translation(H3.tangentAtOrigin(x, y, z));
  },
  inverse: (m) => H3.inverse(m as H3.H3Isometry),
  reorthonormalize: (m) => H3.reorthonormalize(m),
  midpoint: (a, b) => H3.point(add(a, b)),
  distanceFromOrigin: (p) => Math.acosh(Math.max(1, p[3])),
};

export function spaceOf(curvature: 1 | 0 | -1): Space {
  return curvature === 1 ? SPHERICAL : curvature === 0 ? FLAT : HYPERBOLIC;
}

/** The rotation of the x, y, z axes (fixing the origin) taking e_x to the unit 3-vector d. */
export function rotationTowards(d: readonly number[]): Mat4 {
  const x = normalize(vec4(d[0], d[1], d[2], 0));
  const helper = Math.abs(x[2]) < 0.9 ? vec4(0, 0, 1, 0) : vec4(0, 1, 0, 0);
  const y = normalize(orthogonalize(helper, x));
  const z = vec4(
    x[1] * y[2] - x[2] * y[1],
    x[2] * y[0] - x[0] * y[2],
    x[0] * y[1] - x[1] * y[0],
    0,
  );
  return fromColumns(x, y, z, vec4(0, 0, 0, 1));
}
