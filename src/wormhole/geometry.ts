/**
 * Static, spherically symmetric wormholes: ds² = −dt² + dℓ² + r(ℓ)² dΩ². The proper radial
 * distance ℓ runs from −∞ (the lower universe) through the throat at ℓ = 0 to +∞ (the upper
 * one). With no g_tt potential there is no gravity: light and the ship move on the same
 * spatial geodesics, and observers at rest are in free fall.
 *
 * Two shapes:
 * - Ellis (1973): r = √(ρ² + ℓ²).
 * - The "Dneg" wormhole of James, von Tunzelmann, Franklin & Thorne (2015), built for
 *   Interstellar: a cylinder of radius ρ and length 2a, flaring out like the outside of a
 *   mass M: r = ρ + M (x atan x − ½ ln(1 + x²)), x = 2(|ℓ| − a)/(πM).
 */
export interface Shape {
  readonly kind: "ellis" | "dneg";
  /** Throat radius ρ. */
  readonly rho: number;
  /** Dneg: half the throat length a. */
  readonly a: number;
  /** Dneg: lensing mass M (sets how gently the throat flares out). */
  readonly m: number;
}

/** r(ℓ) and dr/dℓ. */
export function radius(s: Shape, l: number): [number, number] {
  if (s.kind === "ellis") {
    const r = Math.hypot(s.rho, l);
    return [r, l / r];
  }
  const al = Math.abs(l);
  if (al <= s.a) return [s.rho, 0];
  const m = Math.max(s.m, 1e-4);
  const x = (2 * (al - s.a)) / (Math.PI * m);
  const r = s.rho + m * (x * Math.atan(x) - 0.5 * Math.log1p(x * x));
  return [r, Math.sign(l) * (2 / Math.PI) * Math.atan(x)];
}

/**
 * A geodesic in its plane of motion: proper distance ℓ, the angle φ swept about the centre,
 * and the heading α measured from the direction of increasing ℓ. The conserved impact
 * parameter is b = r sin α.
 *
 *   dℓ/ds = cos α,   dφ/ds = sin α / r,   dα/ds = −r′ sin α / r.
 *
 * In a picture where the angular position φ is drawn as a direction, the heading points along
 * ψ = φ + α, which turns at dψ/ds = (1 − r′) sin α / r: not at all in flat space (r′ = 1).
 */
export interface Ray {
  l: number;
  phi: number;
  alpha: number;
}

function deriv(s: Shape, y: Ray): Ray {
  const [r, dr] = radius(s, y.l);
  const sa = Math.sin(y.alpha);
  return { l: Math.cos(y.alpha), phi: sa / r, alpha: (-dr * sa) / r };
}

/** One RK4 step of length h. */
export function step(s: Shape, y: Ray, h: number): Ray {
  const add = (a: Ray, k: Ray, f: number): Ray => ({
    l: a.l + f * k.l,
    phi: a.phi + f * k.phi,
    alpha: a.alpha + f * k.alpha,
  });
  const k1 = deriv(s, y);
  const k2 = deriv(s, add(y, k1, h / 2));
  const k3 = deriv(s, add(y, k2, h / 2));
  const k4 = deriv(s, add(y, k3, h));
  return {
    l: y.l + (h / 6) * (k1.l + 2 * k2.l + 2 * k3.l + k4.l),
    phi: y.phi + (h / 6) * (k1.phi + 2 * k2.phi + 2 * k3.phi + k4.phi),
    alpha: y.alpha + (h / 6) * (k1.alpha + 2 * k2.alpha + 2 * k3.alpha + k4.alpha),
  };
}

/** Step length: a fraction of the local scale, the larger of r and the throat. */
export function stepLength(s: Shape, l: number, scale: number): number {
  return scale * Math.max(radius(s, l)[0], s.rho);
}

/** How far out a ray counts as having escaped, from a camera at ℓ₀. */
export function escapeDistance(s: Shape, l0: number): number {
  return Math.abs(l0) + 400 * Math.max(s.rho, s.a, s.m);
}

export interface Traced {
  /** +1 if the ray ends in the upper universe (ℓ → +∞), −1 in the lower one, 0 if trapped. */
  side: number;
  /**
   * The sky direction it reaches, as an angle in its plane from the radial direction at the
   * start: the final heading ψ on the upper side, φ + (π − α) on the lower one (where
   * "outwards" is −ℓ).
   */
  angle: number;
  path?: Ray[];
}

/** Follow a ray from ℓ₀ with heading α until it escapes to either side. */
export function trace(
  s: Shape,
  l0: number,
  alpha: number,
  opts: { scale?: number; maxSteps?: number; keepPath?: boolean; stopAt?: number } = {},
): Traced {
  const scale = opts.scale ?? 0.02;
  const far = opts.stopAt ?? escapeDistance(s, l0);
  let y: Ray = { l: l0, phi: 0, alpha };
  const path = opts.keepPath ? [y] : undefined;
  for (let i = 0; i < (opts.maxSteps ?? 20000); i++) {
    // Escaped once far out and heading further out.
    if (y.l > far && Math.cos(y.alpha) > 0) return { side: 1, angle: y.phi + y.alpha, path };
    if (y.l < -far && Math.cos(y.alpha) < 0)
      return { side: -1, angle: y.phi + Math.PI - y.alpha, path };
    y = step(s, y, stepLength(s, y.l, scale));
    path?.push(y);
  }
  return { side: 0, angle: 0, path };
}

type Vec3 = [number, number, number];

const rotateIn = (u: Vec3, v: Vec3, t: number): Vec3 => {
  const c = Math.cos(t),
    sn = Math.sin(t);
  return [c * u[0] + sn * v[0], c * u[1] + sn * v[1], c * u[2] + sn * v[2]];
};

/**
 * The ship: proper distance ℓ, its angular position as a unit 3-vector n, and its axes
 * (right, up, back) as 3-vectors in the same picture, where n is the direction of increasing
 * ℓ. Moving along a geodesic turns n by dφ and every in-plane vector of the frame by dψ about
 * the same axis (parallel transport keeps the angles to the velocity).
 */
export interface Ship {
  l: number;
  n: Vec3;
  axes: [Vec3, Vec3, Vec3];
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Rotate v about the unit axis k by angle t (Rodrigues). */
export function rotateAbout(v: Vec3, k: Vec3, t: number): Vec3 {
  const c = Math.cos(t),
    sn = Math.sin(t);
  const kv = dot(k, v);
  const x: Vec3 = [k[1] * v[2] - k[2] * v[1], k[2] * v[0] - k[0] * v[2], k[0] * v[1] - k[1] * v[0]];
  return [0, 1, 2].map((i) => v[i] * c + x[i] * sn + k[i] * kv * (1 - c)) as Vec3;
}

/** Move the ship a proper distance `dist` along the unit direction `v` (picture 3-vector). */
export function move(s: Shape, ship: Ship, v: Vec3, dist: number): Ship {
  if (dist <= 0) return ship;
  const vr = dot(v, ship.n);
  let t: Vec3 = [v[0] - vr * ship.n[0], v[1] - vr * ship.n[1], v[2] - vr * ship.n[2]];
  const tl = Math.hypot(...t);
  if (tl < 1e-9) {
    // Purely radial: only ℓ changes.
    return { ...ship, l: ship.l + Math.sign(vr) * dist };
  }
  t = [t[0] / tl, t[1] / tl, t[2] / tl];
  // Rotation axis k = n × t, so that rotating n by +θ moves it towards t.
  const n = ship.n;
  const k: Vec3 = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]];
  let y: Ray = { l: ship.l, phi: 0, alpha: Math.atan2(tl, vr) };
  const alpha0 = y.alpha;
  let left = dist;
  while (left > 1e-12) {
    const h = Math.min(left, stepLength(s, y.l, 0.02));
    y = step(s, y, h);
    left -= h;
  }
  const dpsi = y.phi + y.alpha - alpha0;
  const axes = ship.axes.map((a) => rotateAbout(a, k, dpsi)) as [Vec3, Vec3, Vec3];
  // Back to unit length: moving towards −ℓ, a rounding error in |n| grows by exp(2 ∫ ds / r),
  // about 10¹³ over one flight through a long throat.
  const m = rotateIn(n, t, y.phi);
  const ml = Math.hypot(...m);
  return { l: y.l, n: [m[0] / ml, m[1] / ml, m[2] / ml], axes };
}
