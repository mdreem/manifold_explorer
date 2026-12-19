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
import { type Vec4, combine, scale, sub, vec4 } from "./vec4";

/**
 * Hyperbolic 3-space H³ in the hyperboloid model: {p ∈ R⁴ : ⟨p,p⟩ = −1, w > 0} with the
 * Minkowski product ⟨a,b⟩ = ax·bx + ay·by + az·bz − aw·bw. Isometries are SO⁺(3,1).
 * Same conventions as s3.ts: origin (0,0,0,1), frames with columns (right, up, back, position).
 */
export type H3Point = Vec4 & { readonly __brand: "H3Point" };
export type H3Tangent = Vec4 & { readonly __brand: "H3Tangent" };
export type H3Isometry = Mat4 & { readonly __brand: "H3Isometry" };

export const ORIGIN = vec4(0, 0, 0, 1) as H3Point;
export const SIGNATURE = vec4(1, 1, 1, -1);

export function mdot(a: Vec4, b: Vec4): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2] - a[3] * b[3];
}

/** Minkowski length of a spacelike vector. */
export function mlength(v: Vec4): number {
  return Math.sqrt(Math.max(0, mdot(v, v)));
}

/** Scales a timelike vector onto the upper sheet of the hyperboloid. */
export function point(v: Vec4): H3Point {
  const n = Math.sqrt(-mdot(v, v));
  return scale(v, (v[3] < 0 ? -1 : 1) / n) as H3Point;
}

export function tangent(p: H3Point, v: Vec4): H3Tangent {
  return combine(v, 1, p, mdot(p, v)) as H3Tangent;
}

export function tangentAtOrigin(x: number, y: number, z: number): H3Tangent {
  return vec4(x, y, z, 0) as H3Tangent;
}

/** cosh|v|·p + sinh|v|·v/|v| */
export function exp(p: H3Point, v: H3Tangent): H3Point {
  const t = mlength(v);
  if (t < 1e-15) return point(combine(p, 1, v, 1));
  return combine(p, Math.cosh(t), v, Math.sinh(t) / t) as H3Point;
}

export function log(p: H3Point, q: H3Point): H3Tangent {
  const u = combine(q, 1, p, mdot(p, q));
  const s = mlength(u);
  if (s < 1e-15) return vec4() as H3Tangent;
  return scale(u, distance(p, q) / s) as H3Tangent;
}

/** d = 2·asinh(|p − q|/2), accurate for small distances unlike acosh(−⟨p,q⟩). */
export function distance(p: H3Point, q: H3Point): number {
  return 2 * Math.asinh(mlength(sub(p, q)) / 2);
}

function linearMap(f: (x: Vec4) => Vec4): Mat4 {
  return fromColumns(
    f(vec4(1, 0, 0, 0)),
    f(vec4(0, 1, 0, 0)),
    f(vec4(0, 0, 1, 0)),
    f(vec4(0, 0, 0, 1)),
  );
}

/** Rotation by θ in the plane of Minkowski-orthonormal spacelike a, b. */
export function planeRotation(a: Vec4, b: Vec4, theta: number): H3Isometry {
  const c = Math.cos(theta) - 1;
  const s = Math.sin(theta);
  return linearMap((x) => {
    const al = mdot(x, a);
    const be = mdot(x, b);
    return vec4(
      x[0] + al * (c * a[0] + s * b[0]) + be * (c * b[0] - s * a[0]),
      x[1] + al * (c * a[1] + s * b[1]) + be * (c * b[1] - s * a[1]),
      x[2] + al * (c * a[2] + s * b[2]) + be * (c * b[2] - s * a[2]),
      x[3] + al * (c * a[3] + s * b[3]) + be * (c * b[3] - s * a[3]),
    );
  }) as H3Isometry;
}

/** Boost by rapidity θ moving the timelike unit t towards the spacelike unit n (⟨t,n⟩ = 0). */
export function boost(t: Vec4, n: Vec4, theta: number): H3Isometry {
  const c = Math.cosh(theta) - 1;
  const s = Math.sinh(theta);
  return linearMap((x) => {
    const al = -mdot(x, t);
    const be = mdot(x, n);
    const r = vec4();
    for (let i = 0; i < 4; i++)
      r[i] = x[i] + al * (c * t[i] + s * n[i]) + be * (s * t[i] + c * n[i]);
    return r;
  }) as H3Isometry;
}

export function translation(v: H3Tangent): H3Isometry {
  const t = mlength(v);
  if (t < 1e-15) return identity() as H3Isometry;
  return boost(ORIGIN, scale(v, 1 / t), t);
}

export function compose(a: H3Isometry, b: H3Isometry): H3Isometry {
  return multiply(a, b) as H3Isometry;
}

/** M⁻¹ = η Mᵀ η for M in O(3,1). */
export function inverse(m: H3Isometry): H3Isometry {
  const t = transpose(m);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) t[4 * c + r] *= SIGNATURE[c] * SIGNATURE[r];
  return t as H3Isometry;
}

export function apply(m: H3Isometry, p: H3Point): H3Point {
  return transformVec(m, p) as H3Point;
}

/** Minkowski Gram–Schmidt: position first, then back, up, right (det kept at +1). */
export function reorthonormalize(f: Mat4): H3Isometry {
  const p = point(column(f, 3));
  const unit = (v: Vec4): Vec4 => scale(v, 1 / mlength(v));
  const orth = (v: Vec4, ...basis: Vec4[]): Vec4 => {
    let r = v;
    for (const b of basis) r = combine(r, 1, b, -mdot(r, b) / mdot(b, b));
    return r;
  };
  const b = unit(orth(column(f, 2), p));
  const u = unit(orth(column(f, 1), p, b));
  let r = unit(orth(column(f, 0), p, b, u));
  const m = fromColumns(r, u, b, p);
  if (determinant(m) < 0) {
    r = scale(r, -1);
    return fromColumns(r, u, b, p) as H3Isometry;
  }
  return m as H3Isometry;
}
