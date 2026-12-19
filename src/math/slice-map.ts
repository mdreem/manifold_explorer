import type { Vec4 } from "./vec4";

/**
 * Maps of a totally geodesic 2-dimensional slice through the camera, for the diagram insets.
 * The slice is spanned at the camera point p by two orthonormal tangents f (drawn up, "ahead")
 * and n (drawn right). Points off the slice are projected onto it; `off` says how far off.
 *
 * In S³ the slice is a great 2-sphere, drawn as two discs glued along their rims: the near
 * hemisphere (closer to p) stereographically from −p, the far one from p, both with p's side
 * up. Geodesics through p are straight lines through the discs' centres, at the angle they
 * leave p at; every other great circle is a circle (or line) that meets the rim at a pair of
 * opposite points. In E³ the slice is a plane, in H³ a geodesic plane in the Poincaré disc.
 */
export interface MapPoint {
  /** 0: near disc (or the only one), 1: far disc. */
  readonly disc: 0 | 1;
  /** Coordinates in the unit disc (S³, H³) or in the model's units (E³). */
  readonly x: number;
  readonly y: number;
  /** Distance from the slice, in the model's units. */
  readonly off: number;
}

export interface SliceMap {
  readonly curvature: 1 | 0 | -1;
  map(q: Vec4): MapPoint;
}

const d4 = (a: Vec4, b: Vec4) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
const m4 = (a: Vec4, b: Vec4) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] - a[3] * b[3];

export function sphericalSlice(p: Vec4, f: Vec4, n: Vec4): SliceMap {
  return {
    curvature: 1,
    map(q) {
      let a = d4(q, p),
        b = d4(q, n),
        c = d4(q, f);
      const m = Math.hypot(a, b, c);
      const off = Math.acos(Math.min(1, m));
      if (m < 1e-12) return { disc: 0, x: 0, y: 0, off };
      a /= m;
      b /= m;
      c /= m;
      return a >= 0
        ? { disc: 0, x: b / (1 + a), y: c / (1 + a), off }
        : { disc: 1, x: b / (1 - a), y: c / (1 - a), off };
    },
  };
}

export function flatSlice(p: Vec4, f: Vec4, n: Vec4): SliceMap {
  return {
    curvature: 0,
    map(q) {
      const d = [q[0] / q[3] - p[0] / p[3], q[1] / q[3] - p[1] / p[3], q[2] / q[3] - p[2] / p[3]];
      const b = d[0] * n[0] + d[1] * n[1] + d[2] * n[2];
      const c = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
      const off = Math.sqrt(Math.max(0, d[0] ** 2 + d[1] ** 2 + d[2] ** 2 - b * b - c * c));
      return { disc: 0, x: b, y: c, off };
    },
  };
}

/** p on the hyperboloid (w timelike), f and n spacelike, Minkowski-orthonormal at p. */
export function hyperbolicSlice(p: Vec4, f: Vec4, n: Vec4): SliceMap {
  return {
    curvature: -1,
    map(q) {
      let a = -m4(q, p),
        b = m4(q, n),
        c = m4(q, f);
      const m2 = a * a - b * b - c * c;
      // −⟨q, q⟩ = 1 = m² − (component off the slice)², so off = asinh(√(m² − 1)).
      const off = Math.asinh(Math.sqrt(Math.max(0, m2 - 1)));
      const m = Math.sqrt(Math.max(m2, 1e-12));
      a /= m;
      b /= m;
      c /= m;
      return { disc: 0, x: b / (1 + a), y: c / (1 + a), off };
    },
  };
}

/**
 * Splits a sampled curve into runs that stay on one disc (S³) so that each run can be drawn as
 * one polyline; a run ends where the curve crosses the rim.
 */
export function runs(points: readonly MapPoint[]): MapPoint[][] {
  const out: MapPoint[][] = [];
  let cur: MapPoint[] = [];
  for (const pt of points) {
    if (cur.length && cur[cur.length - 1].disc !== pt.disc) {
      out.push(cur);
      cur = [];
    }
    cur.push(pt);
  }
  if (cur.length) out.push(cur);
  return out;
}
