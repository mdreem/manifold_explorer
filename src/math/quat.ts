import { type Mat4, fromColumns } from "./mat4";
import { type Vec4, normalize, vec4 } from "./vec4";

/**
 * Quaternions as Vec4 (x, y, z, w) = w + xi + yj + zk. Unit quaternions are the points of S³,
 * so S³ is a group, and every rotation of R⁴ is p ↦ l·p·r̄ for a pair of unit quaternions.
 */
export function qmul(a: Vec4, b: Vec4): Vec4 {
  return vec4(
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  );
}

export function qconj(a: Vec4): Vec4 {
  return vec4(-a[0], -a[1], -a[2], a[3]);
}

export const QI = vec4(1, 0, 0, 0);
export const QJ = vec4(0, 1, 0, 0);
export const QK = vec4(0, 0, 1, 0);
export const QONE = vec4(0, 0, 0, 1);

/** Matrix of p ↦ q·p (a left isoclinic rotation of R⁴). */
export function leftMultiplication(q: Vec4): Mat4 {
  return fromColumns(qmul(q, QI), qmul(q, QJ), qmul(q, QK), qmul(q, QONE));
}

/** Matrix of p ↦ p·q (a right isoclinic rotation of R⁴). */
export function rightMultiplication(q: Vec4): Mat4 {
  return fromColumns(qmul(QI, q), qmul(QJ, q), qmul(QK, q), qmul(QONE, q));
}

/** Unit quaternion rotating the unit 3-vector u onto v under x ↦ q·x·q̄. */
export function rotationBetween(u: readonly number[], v: readonly number[]): Vec4 {
  const d = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  if (d < -1 + 1e-9) {
    // Half turn about any axis orthogonal to u.
    const a = Math.abs(u[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const axis = [u[1] * a[2] - u[2] * a[1], u[2] * a[0] - u[0] * a[2], u[0] * a[1] - u[1] * a[0]];
    return normalize(vec4(axis[0], axis[1], axis[2], 0));
  }
  const c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  return normalize(vec4(c[0], c[1], c[2], 1 + d));
}
