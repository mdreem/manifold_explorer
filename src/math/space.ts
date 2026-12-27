import * as H3 from "./h3";
import { type Mat4, column, fromColumns, identity, multiply } from "./mat4";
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
  /**
   * Undoes rounding drift in a frame (columns right, up, back, position). In E³ and H³ a frame
   * mirrored by a glued wall stays mirrored.
   */
  reorthonormalize(m: Mat4): Mat4;
  /** The midpoint of the geodesic segment between two points. */
  midpoint(a: Vec4, b: Vec4): Vec4;
  /** Geodesic distance of a point from the origin. */
  distanceFromOrigin(p: Vec4): number;
}

/**
 * Parallel transport of the tangent vector n (n_w = 0) along the geodesic from the origin e_w to p,
 * in the space of curvature k = ±1: n − k ⟨n, p⟩ (p + e_w) / (1 + p_w). The projection of n onto the
 * tangent space at p is something else: it scales the part of n along the geodesic by cos d or
 * cosh d, which turns it over in S³ beyond d = π/2.
 */
function carried(p: Vec4, n: Vec4, k: 1 | -1): Vec4 {
  const a = (-k * (n[0] * p[0] + n[1] * p[1] + n[2] * p[2])) / (1 + p[3]);
  return vec4(n[0] + a * p[0], n[1] + a * p[1], n[2] + a * p[2], a * (p[3] + 1));
}

export const SPHERICAL: Space = {
  curvature: 1,
  exp(x, y, z) {
    return S3.exp(S3.ORIGIN, S3.tangentAtOrigin(x, y, z));
  },
  normalAt(p, n) {
    // At the antipode every direction leads there; take the one along x.
    if (p[3] < -1 + 1e-12) return vec4(-n[0], n[1], n[2], 0);
    return carried(p, n, 1);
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
    const r = normalize(orthogonalize(xyz(column(m, 0)), b, u));
    const p = column(m, 3);
    p[3] = 1;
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
    return carried(p, n, -1);
  },
  translation(x, y, z) {
    return H3.translation(H3.tangentAtOrigin(x, y, z));
  },
  inverse: (m) => H3.inverse(m as H3.H3Isometry),
  reorthonormalize: (m) => H3.reorthonormalize(m),
  midpoint: (a, b) => H3.point(add(a, b)),
  // acosh(w) would lose distances below 1e-8, where w rounds to 1.
  distanceFromOrigin: (p) => Math.asinh(Math.hypot(p[0], p[1], p[2])),
};

export function spaceOf(curvature: 1 | 0 | -1): Space {
  return curvature === 1 ? SPHERICAL : curvature === 0 ? FLAT : HYPERBOLIC;
}

/** Largest |entry| of the difference of two matrices, or of the first from the identity. */
function farthest(a: ArrayLike<number>, b?: ArrayLike<number>): number {
  let d = 0;
  for (let i = 0; i < 16; i++) d = Math.max(d, Math.abs(a[i] - (b ? b[i] : i % 5 === 0 ? 1 : 0)));
  return d;
}

/**
 * The frame of `space` that sixteen numbers from outside (a link) describe, or undefined if they
 * describe none. Parsing, not repairing: `reorthonormalize` alone turns anything into something
 * (sixteen zeros stay zeros, parallel columns become arbitrary ones). So the result must be an
 * isometry of the space (f⁻¹f = 1), and it must still be the frame that was given.
 *
 * "Still the same" is loose on purpose. A link carries six digits, and in H³ the entries grow
 * like cosh of the distance from the origin, so a rounded frame five units out comes back up to a
 * tenth off, and such links were always accepted. Numbers that are no frame at all are off by
 * about one.
 */
export function parseFrame(space: Space, xs: ArrayLike<number>): Mat4 | undefined {
  if (xs.length !== 16) return undefined;
  const given = Float64Array.from(xs);
  if (!given.every(Number.isFinite)) return undefined;
  const f = space.reorthonormalize(given);
  if (!f.every(Number.isFinite)) return undefined;
  const size = Math.max(1, ...Array.from(given, Math.abs));
  if (farthest(f, given) > 0.25 * size) return undefined;
  if (farthest(multiply(space.inverse(f), f)) > 1e-9 * size * size) return undefined;
  return f;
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

/**
 * The tangent vector at the origin whose exponential is p (the logarithm map), in model
 * units: the direction of p from the origin times its geodesic distance.
 */
export function logFromOrigin(space: Space, p: Vec4): [number, number, number] {
  const d = space.distanceFromOrigin(p);
  const n = Math.hypot(p[0], p[1], p[2]);
  // At the antipode of S³ every direction is right; take the one along x.
  if (n < 1e-15) return [space.curvature > 0 && p[3] < 0 ? d : 0, 0, 0];
  return [(p[0] / n) * d, (p[1] / n) * d, (p[2] / n) * d];
}

/** The isometry sliding the origin to p along the geodesic between them (no twist). */
export function translationTo(space: Space, p: Vec4): Mat4 {
  const [x, y, z] = logFromOrigin(space, p);
  return space.translation(x, y, z);
}

/** A space of curvature K (1/m²) and its metres per model unit. */
export interface ScaledSpace {
  readonly space: Space;
  /** Metres per model unit: the curvature radius 1/√|K|, or 1 for flat space. */
  readonly unit: number;
  /** Sectional curvature in 1/m². */
  readonly K: number;
}

/** Below this |K| (1/m²) the space is drawn as flat: the curvature radius exceeds 100 m. */
export const FLAT_BELOW = 1e-4;

/**
 * One family of spaces for every curvature K, from H³ through E³ to S³ (a κ-parameterised
 * model). Each member is the unit space of its sign with lengths divided by the curvature
 * radius, so a scene measured in metres changes continuously with K: as K → 0 the radius
 * grows without bound and both curved spaces approach flat space.
 */
export function spaceOfCurvature(K: number): ScaledSpace {
  if (Math.abs(K) < FLAT_BELOW) return { space: FLAT, unit: 1, K };
  return { space: K > 0 ? SPHERICAL : HYPERBOLIC, unit: 1 / Math.sqrt(Math.abs(K)), K };
}

/** Geodesic distance in metres between the points at metre offsets a and b from the origin. */
export function distanceBetween(
  s: ScaledSpace,
  a: readonly number[],
  b: readonly number[],
): number {
  const u = s.unit;
  const p = s.space.exp(a[0] / u, a[1] / u, a[2] / u);
  const q = s.space.exp(b[0] / u, b[1] / u, b[2] / u);
  const back = s.space.inverse(translationTo(s.space, p));
  const m = new Float64Array(4);
  for (let r = 0; r < 4; r++)
    m[r] = back[r] * q[0] + back[4 + r] * q[1] + back[8 + r] * q[2] + back[12 + r] * q[3];
  return s.space.distanceFromOrigin(m) * u;
}
