import { type Ray, type Shape, radius, step, stepLength } from "../geometry";

type Vec3 = [number, number, number];

/** A planet: all points within the proper distance `size` of its centre at ℓ = l, direction m. */
export interface Ball {
  l: number;
  m: Vec3;
  size: number;
}

/** The end of the geodesic of length d leaving ℓ with heading α. */
function shoot(s: Shape, l: number, alpha: number, d: number): Ray {
  let y: Ray = { l, phi: 0, alpha };
  const n = Math.max(4, Math.ceil(d / stepLength(s, l, 0.1)));
  for (let i = 0; i < n; i++) y = step(s, y, d / n);
  return y;
}

/**
 * The geodesic from ℓ = l to the point (l1, γ), γ ≥ 0 the angle between them about the centre:
 * its length and starting heading. Newton's method from the straight line in the tangent cone,
 * so only for points close by; undefined if it does not converge, or if that line is longer than
 * `reach`.
 */
function connect(s: Shape, l: number, l1: number, gamma: number, reach: number) {
  const [r, dr] = radius(s, l);
  // Local flat coordinates: x along increasing ℓ, y sideways.
  let x = l1 - l - 0.5 * dr * r * gamma * gamma;
  let y = r * gamma;
  if (Math.hypot(x, y) > reach) return undefined;
  const miss = (px: number, py: number): [number, number] => {
    const e = shoot(s, l, Math.atan2(py, px), Math.hypot(px, py));
    return [e.l - l1, r * (e.phi - gamma)];
  };
  for (let i = 0; i < 12; i++) {
    const [ex, ey] = miss(x, y);
    if (Math.hypot(ex, ey) < 1e-7) return { d: Math.hypot(x, y), alpha: Math.atan2(y, x) };
    const h = 1e-5;
    const [ax, ay] = miss(x + h, y).map((v, j) => (v - [ex, ey][j]) / h);
    const [bx, by] = miss(x, y + h).map((v, j) => (v - [ex, ey][j]) / h);
    const det = ax * by - bx * ay;
    x -= (by * ex - bx * ey) / det;
    y -= (ax * ey - ay * ex) / det;
    if (!(Math.hypot(x, y) < 1e4)) return undefined;
  }
  return undefined;
}

export interface Encounter {
  /** Smallest distance to the planet's centre along the ray, in planet radii (∞: never near). */
  closest: number;
  /** The planet's outward normal where the ray first meets it, in the picture's axes. */
  normal?: Vec3;
}

/**
 * How a ray from ℓ₀ meets the planet, in the wormhole's own geometry: distances to its centre
 * are lengths of geodesics. The shader treats space near the planet as a cone instead.
 * The camera is in direction n, and the ray leaves at α from n towards t.
 */
export function meet(s: Shape, l0: number, alpha: number, n: Vec3, t: Vec3, ball: Ball): Encounter {
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const direction = (phi: number) =>
    n.map((c, i) => Math.cos(phi) * c + Math.sin(phi) * t[i]) as Vec3;
  const angle = (phi: number) => Math.acos(Math.max(-1, Math.min(1, dot(direction(phi), ball.m))));
  const near = 1.5 * ball.size;
  // ℓ is a proper distance, so two points are never closer than their ℓ differ.
  const distance = (y: Ray) => {
    if (Math.abs(y.l - ball.l) > near) return Infinity;
    const gamma = angle(y.phi);
    if (gamma * s.rho > 4 * near || gamma > 2) return Infinity;
    return connect(s, ball.l, y.l, gamma, 2 * ball.size)?.d ?? Infinity;
  };
  const far = Math.max(Math.abs(l0), Math.abs(ball.l)) + 2 * near;
  let y: Ray = { l: l0, phi: 0, alpha };
  let d = distance(y);
  let closest = d;
  let hit: Ray | undefined;
  for (let i = 0; i < 50000; i++) {
    if (Math.abs(y.l) > far && y.l * Math.cos(y.alpha) > 0) break;
    const h = Math.min(0.05 * ball.size, stepLength(s, y.l, 0.02));
    const next = step(s, y, h);
    const after = distance(next);
    if (!hit && d > ball.size && after <= ball.size) {
      // Bisect the step to the surface.
      let lo = 0;
      let hi = h;
      for (let j = 0; j < 20; j++) {
        const mid = (lo + hi) / 2;
        if (distance(step(s, y, mid)) > ball.size) lo = mid;
        else hi = mid;
      }
      hit = step(s, y, hi);
    }
    closest = Math.min(closest, after);
    y = next;
    d = after;
  }
  if (!hit) return { closest: closest / ball.size };
  // The normal is where the geodesic from the centre to the point sets out. In the picture m is
  // away from the throat, on either side.
  const gamma = angle(hit.phi);
  const to = connect(s, ball.l, hit.l, gamma, 2 * ball.size)!;
  const p = direction(hit.phi);
  const out = Math.sign(ball.l) * Math.cos(to.alpha);
  const across = Math.sin(to.alpha) / Math.max(Math.sin(gamma), 1e-12);
  const normal = ball.m.map((c, i) => out * c + across * (p[i] - Math.cos(gamma) * c)) as Vec3;
  return { closest: closest / ball.size, normal };
}
