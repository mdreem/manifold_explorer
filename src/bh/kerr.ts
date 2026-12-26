/**
 * Kerr spacetime in Kerr–Schild Cartesian coordinates (t, x, y, z), in units of the mass
 * (M = 1, G = c = 1), after gr_raytracer's geometry/spacetimes/kerr.rs
 * (compared with Visser 2007, arXiv:0706.0622):
 *
 *   g_μν = η_μν + f·l_μ·l_ν,   f = 2r³ / (r⁴ + a²z²),
 *   l_μ = (1, (rx + ay)/(r² + a²), (ry − ax)/(r² + a²), z/r),
 *
 * with r the Boyer–Lindquist radius, x² + y² + z² = r² + a²(1 − z²/r²). l is null for both η
 * and g, so g^μν = η^μν − f·l^μ·l^ν with l^μ = (−1, l_x, l_y, l_z). The coordinates are regular
 * across the horizon, and a = 0 is Schwarzschild. The spin points along +z.
 *
 * Geodesics follow Hamilton's equations for H = ½ g^μν p_μ p_ν, with the derivatives of f and
 * l worked out by hand (the shader uses the same formulas in f32).
 */

export type State = Float64Array<ArrayBuffer>; // [t, x, y, z, p_t, p_x, p_y, p_z]

export interface Field {
  r: number;
  f: number;
  /** l_x, l_y, l_z (l_t = 1). */
  l: [number, number, number];
}

export function radius(a: number, x: number, y: number, z: number): number {
  const rho2 = x * x + y * y + z * z;
  const b = rho2 - a * a;
  return Math.sqrt(0.5 * (b + Math.sqrt(b * b + 4 * a * a * z * z)));
}

export function field(a: number, x: number, y: number, z: number): Field {
  const r = radius(a, x, y, z);
  const r2a2 = r * r + a * a;
  return {
    r,
    f: (2 * r * r * r) / (r * r * r * r + a * a * z * z),
    l: [(r * x + a * y) / r2a2, (r * y - a * x) / r2a2, z / r],
  };
}

/** g_μν at (x, y, z), row-major 4×4. */
export function metric(a: number, x: number, y: number, z: number): Float64Array {
  const { f, l } = field(a, x, y, z);
  const lc = [1, l[0], l[1], l[2]];
  const eta = [-1, 1, 1, 1];
  const g = new Float64Array(16);
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) g[4 * i + j] = (i === j ? eta[i] : 0) + f * lc[i] * lc[j];
  return g;
}

export function dot(g: Float64Array, u: ArrayLike<number>, v: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) s += g[4 * i + j] * u[i] * v[j];
  return s;
}

export function lower(g: Float64Array, v: ArrayLike<number>): Float64Array {
  const out = new Float64Array(4);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) out[i] += g[4 * i + j] * v[j];
  return out;
}

/** ∂r/∂x_i, ∂f/∂x_i and ∂l_j/∂x_i (i, j spatial), from the implicit equation for r. */
export function fieldGradient(
  a: number,
  x: number,
  y: number,
  z: number,
): { field: Field; dr: number[]; df: number[]; dl: number[][] } {
  const fl = field(a, x, y, z);
  const { r, f } = fl;
  const rho2 = x * x + y * y + z * z;
  const a2 = a * a;
  const r2 = r * r;
  const den = r * (2 * r2 - rho2 + a2);
  const dr = [(x * r2) / den, (y * r2) / den, (z * r2 + a2 * z) / den];
  const q = r2 * r2 + a2 * z * z;
  const df = [0, 1, 2].map(
    (i) => f * ((3 * dr[i]) / r - (4 * r * r2 * dr[i] + (i === 2 ? 2 * a2 * z : 0)) / q),
  );
  const s = r2 + a2;
  const s2 = s * s;
  const nx = r * x + a * y;
  const ny = r * y - a * x;
  // dl[i][j] = ∂l_j / ∂x_i
  const dl = [0, 1, 2].map((i) => {
    const dnx = dr[i] * x + (i === 0 ? r : 0) + (i === 1 ? a : 0);
    const dny = dr[i] * y + (i === 1 ? r : 0) - (i === 0 ? a : 0);
    const ds = 2 * r * dr[i];
    return [
      (dnx * s - nx * ds) / s2,
      (dny * s - ny * ds) / s2,
      (i === 2 ? 1 / r : 0) - (z * dr[i]) / r2,
    ];
  });
  return { field: fl, dr, df, dl };
}

/** d/dλ of [x^μ, p_μ] for H = ½ g^μν p_μ p_ν. */
export function derivatives(a: number, s: ArrayLike<number>, out: Float64Array): void {
  const { field: fl, df, dl } = fieldGradient(a, s[1], s[2], s[3]);
  const { f, l } = fl;
  const [pt, px, py, pz] = [s[4], s[5], s[6], s[7]];
  const L = -pt + l[0] * px + l[1] * py + l[2] * pz;
  out[0] = -pt + f * L;
  out[1] = px - f * L * l[0];
  out[2] = py - f * L * l[1];
  out[3] = pz - f * L * l[2];
  out[4] = 0;
  for (let i = 0; i < 3; i++) {
    const dL = px * dl[i][0] + py * dl[i][1] + pz * dl[i][2];
    out[5 + i] = 0.5 * L * L * df[i] + f * L * dL;
  }
}

/** H = ½ g^μν p_μ p_ν: 0 for light, −½ for a massive particle with unit-normalised p. */
export function hamiltonian(a: number, s: ArrayLike<number>): number {
  const { f, l } = field(a, s[1], s[2], s[3]);
  const [pt, px, py, pz] = [s[4], s[5], s[6], s[7]];
  const L = -pt + l[0] * px + l[1] * py + l[2] * pz;
  return 0.5 * (-pt * pt + px * px + py * py + pz * pz - f * L * L);
}

/**
 * The state with p_t set anew so that p is a unit future-directed 4-velocity, g(u, u) = −1, for its
 * spatial part. Thrust and the integrator both let the norm drift, and a camera tetrad built on a
 * u that is off is not orthonormal: its "light rays" are not null, which moves the edge of the
 * shadow. H = −½ is a quadratic for p_t with two real roots everywhere; this one has u^t > 0.
 */
export function unitMomentum(a: number, s: State): State {
  const { f, l } = field(a, s[1], s[2], s[3]);
  const [px, py, pz] = [s[5], s[6], s[7]];
  const lp = l[0] * px + l[1] * py + l[2] * pz;
  const ut = Math.sqrt((1 + f) * (1 + px * px + py * py + pz * pz) - f * lp * lp);
  const out = Float64Array.from(s);
  out[4] = (f * lp - ut) / (1 + f);
  return out;
}

const k1 = new Float64Array(8),
  k2 = new Float64Array(8),
  k3 = new Float64Array(8),
  k4 = new Float64Array(8),
  tmp = new Float64Array(8);

/** One classical Runge–Kutta step of size h in the affine parameter (or proper time). */
export function rk4(
  a: number,
  s: State,
  h: number,
  accel?: (s: State, out: Float64Array) => void,
): State {
  const d = (src: ArrayLike<number>, out: Float64Array) => {
    derivatives(a, src, out);
    if (accel) accel(src as State, out);
  };
  d(s, k1);
  for (let i = 0; i < 8; i++) tmp[i] = s[i] + 0.5 * h * k1[i];
  d(tmp, k2);
  for (let i = 0; i < 8; i++) tmp[i] = s[i] + 0.5 * h * k2[i];
  d(tmp, k3);
  for (let i = 0; i < 8; i++) tmp[i] = s[i] + h * k3[i];
  d(tmp, k4);
  const out = new Float64Array(8);
  for (let i = 0; i < 8; i++) out[i] = s[i] + (h / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
  return out;
}

/** The contravariant velocity dx^μ/dλ = g^μν p_ν. */
export function velocity(a: number, s: ArrayLike<number>): Float64Array {
  const out = new Float64Array(8);
  derivatives(a, s, out);
  return out.slice(0, 4);
}

/** Outer horizon r₊ = M + √(M² − a²). */
export function horizon(a: number): number {
  return 1 + Math.sqrt(Math.max(0, 1 - a * a));
}

/** Inner (Cauchy) horizon r₋ = M − √(M² − a²): 0 for Schwarzschild. */
export function innerHorizon(a: number): number {
  return 1 - Math.sqrt(Math.max(0, 1 - a * a));
}

/**
 * How fast the observer u moves, as a fraction of c, against a local reference observer:
 * the static one (at rest in the coordinates) where it exists, outside the ergosphere (f < 1);
 * elsewhere, down to and inside the horizon, the observer at rest in the Kerr–Schild time
 * slices (4-velocity normal to t = const, n_μ = −(1 + f)^(−½) ∂_μ t, since g^tt = −(1 + f)).
 * From γ = −g(u, u_ref): β = √(1 − 1/γ²).
 */
export function observerSpeed(
  a: number,
  pos: ArrayLike<number>,
  u: ArrayLike<number>,
): { beta: number; gamma: number; reference: "static" | "slice" } {
  const fl = field(a, pos[1], pos[2], pos[3]);
  let gamma: number;
  let reference: "static" | "slice";
  if (fl.f < 1) {
    gamma = -dot(metric(a, pos[1], pos[2], pos[3]), u, staticVelocity(a, pos[1], pos[2], pos[3]));
    reference = "static";
  } else {
    gamma = u[0] / Math.sqrt(1 + fl.f);
    reference = "slice";
  }
  gamma = Math.max(1, gamma);
  return { beta: Math.sqrt(1 - 1 / (gamma * gamma)), gamma, reference };
}

/** Innermost stable circular orbit (Bardeen, Press & Teukolsky 1972); prograde for a > 0. */
export function isco(a: number): number {
  const z1 = 1 + Math.cbrt(1 - a * a) * (Math.cbrt(1 + a) + Math.cbrt(1 - a));
  const z2 = Math.sqrt(3 * a * a + z1 * z1);
  return 3 + z2 - Math.sign(a) * Math.sqrt((3 - z1) * (3 + z1 + 2 * z2));
}

/** Prograde photon orbit radius in the equatorial plane. */
export function photonOrbit(a: number): number {
  return 2 * (1 + Math.cos((2 / 3) * Math.acos(-a)));
}

/** Angular velocity dφ/dt of a prograde circular equatorial orbit at radius r. */
export function keplerOmega(a: number, r: number): number {
  return 1 / (Math.pow(r, 1.5) + a);
}

/**
 * 4-velocity of a circular equatorial orbit through (x, y, 0) with angular velocity Ω about
 * +z: u = u^t (1, −Ω y, Ω x, 0), normalised to g(u, u) = −1. At fixed r the Kerr–Schild φ
 * advances like Boyer–Lindquist φ, and x + iy = (r + ia)·e^{iφ} turns rigidly, so the BL Ω
 * carries over. Note the BL radius there is √(x² + y² − a²). Defaults to the Kepler orbit.
 */
export function circularVelocity(
  a: number,
  x: number,
  y: number,
  omega = keplerOmega(a, radius(a, x, y, 0)),
): Float64Array {
  const g = metric(a, x, y, 0);
  const v = Float64Array.of(1, -omega * y, omega * x, 0);
  const n = dot(g, v, v);
  const ut = 1 / Math.sqrt(-n);
  return v.map((c) => c * ut);
}

/**
 * 4-velocity of the orbit of constant r through `pos` that heads along `dir`: a circle in the
 * equatorial plane or without spin, otherwise a "spherical" orbit that keeps its r while its plane
 * turns (Wilkins 1972). `dir` is first made tangent to the surface r = const, which gives
 * dr/dτ = 0; the speed is then the one root of d²r/dτ² = 0, found by bisection between rest and
 * the speed of light. Null where no such orbit exists (inside the light orbit for that direction).
 */
export function sphericalVelocity(
  a: number,
  pos: ArrayLike<number>,
  dir: ArrayLike<number>,
): Float64Array | null {
  const [x, y, z] = [pos[0], pos[1], pos[2]];
  const { dr } = fieldGradient(a, x, y, z);
  const dr2 = dr[0] * dr[0] + dr[1] * dr[1] + dr[2] * dr[2];
  const along = (dir[0] * dr[0] + dir[1] * dr[1] + dir[2] * dr[2]) / dr2;
  const t = [dir[0] - along * dr[0], dir[1] - along * dr[1], dir[2] - along * dr[2]];
  const len = Math.hypot(t[0], t[1], t[2]);
  if (!(len > 1e-9)) return null;
  for (let i = 0; i < 3; i++) t[i] /= len;

  // v = (1, ω t) is timelike between the roots of g(v, v) = A + 2Bω + Cω² = 0.
  const g = metric(a, x, y, z);
  const A = g[0];
  const B = g[1] * t[0] + g[2] * t[1] + g[3] * t[2];
  let C = 0;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C += g[4 * (i + 1) + j + 1] * t[i] * t[j];
  const disc = B * B - A * C;
  if (!(disc > 0) || !(C > 0)) return null;
  const hi0 = (-B + Math.sqrt(disc)) / C;
  const lo0 = Math.max(0, (-B - Math.sqrt(disc)) / C);
  if (!(hi0 > lo0)) return null;

  // d²r/dλ² along the geodesic with dx/dλ = v: the rate of ∂r·ẋ, by a central difference along
  // the flow. Its sign does not depend on how v is normalised.
  const k = new Float64Array(8);
  const probe = new Float64Array(8);
  const rate = (s: Float64Array): number => {
    derivatives(a, s, k);
    const d = fieldGradient(a, s[1], s[2], s[3]).dr;
    return d[0] * k[1] + d[1] * k[2] + d[2] * k[3];
  };
  const s = new Float64Array(8);
  const flow = new Float64Array(8);
  const accel = (omega: number): number => {
    const p = lower(g, [1, omega * t[0], omega * t[1], omega * t[2]]);
    s.set([0, x, y, z, p[0], p[1], p[2], p[3]]);
    derivatives(a, s, flow);
    const eps = 1e-4 * Math.hypot(x, y, z);
    for (let i = 0; i < 8; i++) probe[i] = s[i] + eps * flow[i];
    const plus = rate(probe);
    for (let i = 0; i < 8; i++) probe[i] = s[i] - eps * flow[i];
    return (plus - rate(probe)) / (2 * eps);
  };

  const span = hi0 - lo0;
  let lo = lo0 + 1e-9 * span;
  let hi = hi0 - 1e-9 * span;
  // Too slow falls in, fast enough flies out; without that change of sign there is no orbit.
  if (!(accel(lo) < 0) || !(accel(hi) > 0)) return null;
  for (let i = 0; i < 60; i++) {
    const mid = 0.5 * (lo + hi);
    if (accel(mid) < 0) lo = mid;
    else hi = mid;
  }
  const omega = 0.5 * (lo + hi);
  const v = Float64Array.of(1, omega * t[0], omega * t[1], omega * t[2]);
  const n = dot(g, v, v);
  if (!(n < 0)) return null;
  return v.map((c) => c / Math.sqrt(-n));
}

/** 4-velocity of the observer at rest in the coordinates (along ∂_t); needs f < 1. */
export function staticVelocity(a: number, x: number, y: number, z: number): Float64Array {
  const g = metric(a, x, y, z);
  return Float64Array.of(1 / Math.sqrt(-g[0]), 0, 0, 0);
}

/**
 * The 4-velocity of the observer at rest in the Kerr–Schild time slices, n^μ = −α g^μν ∂_ν t with
 * α = (1 + f)^(−½). Unlike the static one it exists everywhere, inside the horizon too.
 */
export function sliceVelocity(a: number, x: number, y: number, z: number): Float64Array {
  const { f, l } = field(a, x, y, z);
  const w = Math.sqrt(1 + f);
  return Float64Array.of(w, (-f * l[0]) / w, (-f * l[1]) / w, (-f * l[2]) / w);
}

/** The coordinate axes as hints for a tetrad. */
const COORDINATES = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
] as const;

/**
 * The 4-velocity that has, at the same place round a hole of spin `to`, the speed and heading that
 * u has at spin `from`, both as measured by the observer at rest in the time slices. Its components
 * in that observer's frame stay the same, so going through many spins ends where one jump would.
 */
export function sameVelocity(
  from: number,
  to: number,
  pos: ArrayLike<number>,
  u: ArrayLike<number>,
): Float64Array {
  const at = [0, pos[0], pos[1], pos[2]];
  const frame = (a: number) => tetrad(a, at, sliceVelocity(a, pos[0], pos[1], pos[2]), COORDINATES);
  const g = metric(from, pos[0], pos[1], pos[2]);
  const parts = frame(from).map((e, i) => (i === 0 ? -1 : 1) * dot(g, u, e));
  const out = new Float64Array(4);
  frame(to).forEach((e, i) => e.forEach((c, m) => (out[m] += parts[i] * c)));
  return out;
}

/**
 * Orthonormal tetrad for the observer u: e₀ = u, then the three spatial hints (coordinate
 * vectors, right, up, back) Gram–Schmidt'ed against u and each other with the metric.
 */
export function tetrad(
  a: number,
  pos: ArrayLike<number>,
  u: ArrayLike<number>,
  hints: readonly ArrayLike<number>[],
): Float64Array[] {
  const g = metric(a, pos[1], pos[2], pos[3]);
  const basis: Float64Array[] = [Float64Array.from(u)];
  for (const h of hints) {
    let v = Float64Array.of(0, h[0], h[1], h[2]);
    for (let k = 0; k < basis.length; k++) {
      const e = basis[k];
      const sign = k === 0 ? -1 : 1; // g(e₀, e₀) = −1
      const c = dot(g, v, e) / sign;
      v = v.map((vi, i) => vi - c * e[i]);
    }
    const n = Math.sqrt(dot(g, v, v));
    basis.push(v.map((vi) => vi / n));
  }
  return basis;
}

/**
 * The tetrad of a ship with 4-velocity u whose axes point along the coordinate vectors `hints`
 * (right, up, back) as fixed by the observer n at rest in the Kerr–Schild time slices. The hints
 * have no time part, so they lie in n's space exactly; the boost from n to u then carries the
 * axes along without turning them. Projecting the hints onto u's space directly, as `tetrad`
 * does, tilts them towards the motion by an angle that grows with γ: a ship that keeps
 * thrusting forwards would slowly turn away from where it is going.
 */
export function shipTetrad(
  a: number,
  pos: ArrayLike<number>,
  u: ArrayLike<number>,
  hints: readonly ArrayLike<number>[],
): Float64Array[] {
  const g = metric(a, pos[1], pos[2], pos[3]);
  const n = sliceVelocity(a, pos[1], pos[2], pos[3]);
  const gamma = -dot(g, u, n);
  const [, ...axes] = tetrad(a, pos, n, hints);
  return [
    Float64Array.from(u),
    ...axes.map((e) => {
      const s = dot(g, e, u) / (1 + gamma);
      return e.map((c, i) => c + s * (u[i] + n[i]));
    }),
  ];
}

/**
 * Page–Thorne flux of a thin disc (M = 1), up to a constant: zero at the ISCO, peaking a few
 * radii out. The closed form of the integral of Page & Thorne (1974); kerr.test.ts integrates it.
 */
export function pageThorneFlux(a: number, r: number): number {
  const r0 = isco(a);
  if (r <= r0) return 0;
  const x = Math.sqrt(r);
  const x0 = Math.sqrt(r0);
  const th = Math.acos(a);
  const x1 = 2 * Math.cos((th - Math.PI) / 3);
  const x2 = 2 * Math.cos((th + Math.PI) / 3);
  const x3 = -2 * Math.cos(th / 3);
  const term = (xi: number, xj: number, xk: number) =>
    ((3 * (xi - a) * (xi - a)) / (xi * (xi - xj) * (xi - xk))) * Math.log((x - xi) / (x0 - xi));
  const bracket =
    x - x0 - 1.5 * a * Math.log(x / x0) - term(x1, x2, x3) - term(x2, x1, x3) - term(x3, x1, x2);
  return (1.5 / (x * x * x * x * (x * x * x - 3 * x + 2 * a))) * bracket;
}
