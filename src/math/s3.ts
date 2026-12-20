import {
  type Mat4,
  column,
  fromColumns,
  identity,
  multiply,
  transformVec,
  transpose,
  determinant,
} from "./mat4";
import {
  type Vec4,
  combine,
  cross3,
  dot,
  length,
  normalize,
  orthogonalize,
  scale,
  sub,
  add,
  vec4,
} from "./vec4";

/**
 * The unit 3-sphere S³ = {p ∈ R⁴ : |p| = 1}, used in its embedding everywhere (no charts).
 * A space of radius R is this one scaled by R: callers divide lengths by R.
 *
 * Points, tangent vectors and isometries are distinct types so they cannot be mixed up,
 * although all are plain Float64Arrays underneath ("branded" types).
 *
 * Frames: an isometry F whose columns are (right, up, back, position). The camera looks
 * along −back, so at the origin it looks down −z, like a standard GPU camera.
 */
export type S3Point = Vec4 & { readonly __brand: "S3Point" };
export type S3Tangent = Vec4 & { readonly __brand: "S3Tangent" };
export type S3Isometry = Mat4 & { readonly __brand: "S3Isometry" };

export const ORIGIN = vec4(0, 0, 0, 1) as S3Point;

export function point(v: Vec4): S3Point {
  return normalize(v) as S3Point;
}

/** Projects v onto the tangent space at p. */
export function tangent(p: S3Point, v: Vec4): S3Tangent {
  return orthogonalize(v, p) as S3Tangent;
}

/** Tangent vector at the origin: (x, y, z) in the camera's axes. */
export function tangentAtOrigin(x: number, y: number, z: number): S3Tangent {
  return vec4(x, y, z, 0) as S3Tangent;
}

/** Follows the geodesic from p with initial velocity v for unit time: cos|v|·p + sin|v|·v/|v|. */
export function exp(p: S3Point, v: S3Tangent): S3Point {
  const t = length(v);
  if (t < 1e-15) return point(add(p, v));
  return combine(p, Math.cos(t), v, Math.sin(t) / t) as S3Point;
}

/** Inverse of exp: the tangent at p pointing to q, of length d(p, q). Undefined at the antipode. */
export function log(p: S3Point, q: S3Point): S3Tangent {
  const u = orthogonalize(q, p);
  const s = length(u);
  const d = distance(p, q);
  if (s < 1e-15) return vec4() as S3Tangent;
  return scale(u, d / s) as S3Tangent;
}

/** Geodesic (great-circle) distance in [0, π]; 2·atan2 form is accurate for small and large d. */
export function distance(p: S3Point, q: S3Point): number {
  return 2 * Math.atan2(length(sub(p, q)), length(add(p, q)));
}

/**
 * Rotation by θ in the plane of the orthonormal vectors a, b (a turns towards b), fixing the
 * orthogonal plane. Every isometry of S³ is a product of two such rotations.
 */
export function planeRotation(a: Vec4, b: Vec4, theta: number): S3Isometry {
  const c = Math.cos(theta) - 1;
  const s = Math.sin(theta);
  const m = identity();
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      m[4 * col + row] +=
        c * (a[row] * a[col] + b[row] * b[col]) + s * (b[row] * a[col] - a[row] * b[col]);
    }
  }
  return m as S3Isometry;
}

/** Rotation in the plane of coordinate axes i and j (0..3 = x, y, z, w), turning i towards j. */
export function axisRotation(i: number, j: number, theta: number): S3Isometry {
  const m = identity();
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  m[4 * i + i] = c;
  m[4 * j + j] = c;
  m[4 * i + j] = s;
  m[4 * j + i] = -s;
  return m as S3Isometry;
}

/** The isometry that slides the origin along the tangent v (at the origin) for unit time. */
export function translation(v: S3Tangent): S3Isometry {
  const t = length(v);
  if (t < 1e-15) return identity() as S3Isometry;
  return planeRotation(ORIGIN, scale(v, 1 / t), t);
}

export function compose(a: S3Isometry, b: S3Isometry): S3Isometry {
  return multiply(a, b) as S3Isometry;
}

export function inverse(m: S3Isometry): S3Isometry {
  return transpose(m) as S3Isometry;
}

export function apply(m: S3Isometry, p: S3Point): S3Point {
  return transformVec(m, p) as S3Point;
}

export function applyTangent(m: S3Isometry, v: S3Tangent): S3Tangent {
  return transformVec(m, v) as S3Tangent;
}

export function framePosition(f: S3Isometry): S3Point {
  return column(f, 3) as S3Point;
}

/** Frame at `eye` looking at `target`, with `up` as close to the given tangent as possible. */
export function lookAt(eye: S3Point, target: S3Point, upHint: Vec4): S3Isometry {
  const forward = normalize(log(eye, target));
  const back = scale(forward, -1);
  // Gram–Schmidt twice on a unit hint: one pass loses orthogonality when the hint is nearly
  // along the gaze. A hint too short or too close to the gaze falls back to a fixed one.
  const perp = (v: Vec4): Vec4 => orthogonalize(orthogonalize(v, eye, back), eye, back);
  const n = length(upHint);
  let up = n > 1e-100 ? perp(scale(upHint, 1 / n)) : vec4(0, 0, 0, 0);
  if (length(up) < 1e-6) up = perp(vec4(1, 0.3, 0.2, 0.1));
  up = normalize(up);
  // det(right, up, back, eye) must be +1.
  let right = normalize(cross3(up, back, eye));
  const m = fromColumns(right, up, back, eye);
  if (determinant(m) < 0) {
    right = scale(right, -1);
    return fromColumns(right, up, back, eye) as S3Isometry;
  }
  return m as S3Isometry;
}

/**
 * Re-orthonormalizes a frame that drifted through rounding (Gram–Schmidt). The position is
 * kept as the most trusted column, then back, up; right is rebuilt to keep det = +1.
 */
export function reorthonormalize(f: Mat4): S3Isometry {
  const p = normalize(column(f, 3));
  const b = normalize(orthogonalize(column(f, 2), p));
  const u = normalize(orthogonalize(column(f, 1), p, b));
  const r0 = normalize(orthogonalize(column(f, 0), p, b, u));
  // det(r, u, b, p) = −det(u, b, p, r), and det(u, b, p, cross3(u, b, p)) > 0.
  const r = dot(r0, cross3(u, b, p)) <= 0 ? r0 : scale(r0, -1);
  return fromColumns(r, u, b, p) as S3Isometry;
}

/**
 * gr_raytracer's north stereographic chart, with the north pole at our origin:
 * u = (x, y, z)/(1 + w). A point at distance χ in direction n is at tan(χ/2)·n.
 */
export function toNorthStereographic(p: S3Point): [number, number, number] {
  const d = 1 + p[3];
  return [p[0] / d, p[1] / d, p[2] / d];
}

export function fromNorthStereographic(u: readonly number[]): S3Point {
  const s = u[0] * u[0] + u[1] * u[1] + u[2] * u[2];
  const d = 1 + s;
  return vec4((2 * u[0]) / d, (2 * u[1]) / d, (2 * u[2]) / d, (1 - s) / d) as S3Point;
}
