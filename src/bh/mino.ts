/**
 * Kerr light rays from the Carter separation (CPU reference for the shader's Kerr path).
 *
 * Besides the energy E = −p_t and the angular momentum L = p_φ, Kerr null geodesics conserve
 * Carter's constant Q (Carter 1968). In Mino time λ (Mino 2003; dσ = Σ dλ) the radial and polar motions decouple:
 *
 *   (dr/dλ)² = R(r) = (E(r² + a²) − aL)² − Δ (Q + (L − aE)²),
 *   (du/dλ)² = U(u) = Q + (a²E² − Q − L²) u² − a²E² u⁴,     u = cos θ,
 *   dφ/dλ = a (E(r² + a²) − aL)/Δ − aE + L/(1 − u²),
 *
 * so r and u are two independent 1D oscillators, r'' = R'(r)/2 and u'' = U'(u)/2: polynomials,
 * regular through turning points and up to the horizon, and the constants hold exactly.
 * Boyer–Lindquist (t, r, θ, φ) relate to this app's Kerr–Schild coordinates by
 * x + iy = (r + ia) e^{iφ̃} sin θ, z = r cos θ, with φ̃ = φ + Φ(r), Φ' = a/Δ, and
 * p_r(BL) = p_r(KS) + (2r p_t + a L)/Δ.
 */

export interface Mino {
  a: number;
  E: number;
  L: number;
  Q: number;
  /**
   * [ρ = 1/r, dρ/dλ, m (3), dm/dλ (3), ψ]. The polar motion as a point on the unit sphere,
   * m = (sin θ cos φ_L, sin θ sin φ_L, cos θ), where φ_L sweeps the L/sin²θ part of dφ/dλ, and
   * ψ = φ − φ_L the rest. In φ the motion is singular at the poles; m moves smoothly over them.
   */
  s: number[];
}

/** Φ(r) = ∫_∞^r a/Δ dr, so that φ̃ = φ + Φ(r) and both agree at infinity. */
export function phiShift(a: number, r: number): number {
  if (a === 0) return 0;
  const d = Math.sqrt(Math.max(1 - a * a, 0));
  if (d < 1e-3) return -a / (r - 1);
  const rp = 1 + d,
    rm = 1 - d;
  return (a / (rp - rm)) * Math.log((r - rp) / (r - rm));
}

/**
 * Boyer–Lindquist state of a ray at Kerr–Schild (x, y, z) with covariant momentum p. No sin θ,
 * atan2 or 1/Δ, so it holds on the spin axis and in f32: the polar direction m is the Kerr–Schild
 * l = (sin θ cos φ̃, sin θ sin φ̃, cos θ), and with w = (r p_x + a p_y, r p_y − a p_x, r p_z),
 * dm/dλ is w's part tangent to the sphere.
 */
export function toMino(a: number, x: number[], p: number[]): Mino {
  const [X, Y, Z] = x;
  const rho2 = X * X + Y * Y + Z * Z;
  const b = rho2 - a * a;
  const r = Math.sqrt(0.5 * (b + Math.sqrt(b * b + 4 * a * a * Z * Z)));
  const s2 = r * r + a * a;
  const m = [(r * X + a * Y) / s2, (r * Y - a * X) / s2, Z / r];
  const ml = Math.hypot(...m);
  for (let i = 0; i < 3; i++) m[i] /= ml;
  const w = [r * p[1] + a * p[2], r * p[2] - a * p[1], r * p[3]];
  const wm = w[0] * m[0] + w[1] * m[1] + w[2] * m[2];
  const v = w.map((c, i) => c - wm * m[i]);
  const L = X * p[2] - Y * p[1];
  const E = -p[0];
  const Q = v[0] ** 2 + v[1] ** 2 + v[2] ** 2 - a * a * E * E * m[2] * m[2] - L * L;
  const D = r * r - 2 * r + a * a;
  const prKS = m[0] * p[1] + m[1] * p[2] + m[2] * p[3];
  return {
    a,
    E,
    L,
    Q,
    s: [1 / r, -(D * prKS + 2 * r * p[0] + a * L) / (r * r), ...m, ...v, -phiShift(a, r)],
  };
}

/**
 * Derivatives of the state. With ρ = 1/r, (dρ/dλ)² = ρ⁴ R(1/ρ) is a bounded quartic, so far out,
 * where r runs off to infinity in finite Mino time, ρ just runs to 0. m moves on the sphere with
 * speed² |m'|² = Q + L² + a²E²u² (u = m_z), as a particle in the potential −a²E²u²/2:
 * m'' = a²E² u ẑ − (Q + L² + 2a²E²u²) m. And dψ/dλ = aP/Δ − aE.
 */
export function minoDeriv(m: Mino, s: number[]): number[] {
  const { a, E, L, Q } = m;
  const p = s[0],
    u = s[4];
  const K = Q + (L - a * E) ** 2;
  const P = E * (1 + a * a * p * p) - a * L * p * p; // ρ² (E(r² + a²) − aL)
  const D = 1 - 2 * p + a * a * p * p; // ρ² Δ
  const a2E2 = a * a * E * E;
  const w = Q + L * L + 2 * a2E2 * u * u;
  return [
    s[1],
    2 * p * (E * a * a - a * L) * P - K * (p - 3 * p * p + 2 * a * a * p * p * p),
    s[5],
    s[6],
    s[7],
    -w * s[2],
    -w * s[3],
    a2E2 * u - w * u,
    (a * P) / D - a * E,
  ];
}

export function radialPotential(m: Mino, p: number): number {
  const { a, E, L, Q } = m;
  const K = Q + (L - a * E) ** 2;
  return (E * (1 + a * a * p * p) - a * L * p * p) ** 2 - p * p * (1 - 2 * p + a * a * p * p) * K;
}

/**
 * Where a ray heading outwards from radius r turns back, or 0 if it gets away to infinity
 * (E > 0). With E² divided out, R(r) = r⁴ + 2Pr² + 4qr − a²Q/E²; it has a barrier exactly if it is
 * negative at its outer minimum r*, the largest root of the cubic R'/4 = r³ + Pr + q. For a = 0
 * this is the familiar b > √27.
 */
export function turningRadius(m: Mino, r: number): number {
  const { a, E, L, Q } = m;
  const l = L / E;
  const eta = Q / (E * E);
  const P = 0.5 * (a * a - l * l - eta);
  const q = 0.5 * (eta + (l - a) * (l - a));
  if (P >= 0) return 0;
  const w = Math.sqrt(-P / 3);
  const c = (1.5 * q) / (P * w); // cos of three times the root's angle
  if (c < -1) return 0;
  const R = (x: number) => ((x * x + 2 * P) * x + 4 * q) * x - a * a * eta;
  let hi = 2 * w * Math.cos(Math.acos(Math.min(c, 1)) / 3);
  let lo = Math.max(r, 1 + Math.sqrt(1 - a * a));
  if (hi <= lo || R(hi) >= 0) return 0;
  for (let i = 0; i < 20; i++) {
    const mid = 0.5 * (lo + hi);
    if (R(mid) < 0) hi = mid;
    else lo = mid;
  }
  return hi;
}

/**
 * One RK4 step, then back onto the constraints, keeping signs: m on the unit sphere, m' tangent
 * with |m'|² = Q + L² + a²E²u², and (ρ, ρ') moved the shortest way back to ρ'² = R (a Newton step
 * along the gradient, ρ' counted in units of ω = √(Q + L² + a²E²)). Setting ρ' = √R alone would
 * fail near turning points, where the root makes a tiny error of ρ a large one of ρ'.
 */
export function minoStep(m: Mino, s: number[], h: number): number[] {
  const k1 = minoDeriv(m, s);
  const k2 = minoDeriv(
    m,
    s.map((v, i) => v + 0.5 * h * k1[i]),
  );
  const k3 = minoDeriv(
    m,
    s.map((v, i) => v + 0.5 * h * k2[i]),
  );
  const k4 = minoDeriv(
    m,
    s.map((v, i) => v + h * k3[i]),
  );
  const n = s.map((v, i) => v + (h / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
  const l = Math.hypot(n[2], n[3], n[4]);
  for (let i = 2; i < 5; i++) n[i] /= l;
  const dot = n[2] * n[5] + n[3] * n[6] + n[4] * n[7];
  for (let i = 0; i < 3; i++) n[5 + i] -= dot * n[2 + i];
  const want = Math.sqrt(Math.max(m.Q + m.L * m.L + m.a * m.a * m.E * m.E * n[4] * n[4], 0));
  const has = Math.hypot(n[5], n[6], n[7]);
  if (has > 0) for (let i = 5; i < 8; i++) n[i] *= want / has;
  const w2 = Math.max(m.Q + m.L * m.L + m.a * m.a * m.E * m.E, 1e-12);
  const force = minoDeriv(m, n)[1];
  const off = n[1] * n[1] - radialPotential(m, n[0]);
  const size = Math.max((force * force) / w2 + n[1] * n[1], 1e-20);
  const g = Math.max(-1, Math.min(1, (0.5 * off) / size));
  n[0] += (g * force) / w2;
  n[1] -= g * n[1];
  return n;
}

export type Fate =
  | { kind: "sky"; dir: [number, number, number] }
  | { kind: "disc"; r: number }
  | { kind: "hole" }
  | { kind: "lost" };

export interface TraceOptions {
  /** Steps turn n by at most hAngle (rad). */
  hAngle: number;
  /** Steps change ρ by at most hRadial · max(ρ, rhoMin). */
  hRadial: number;
  rhoMin: number;
  disc?: [number, number];
  maxSteps?: number;
}

export const hermite = (y0: number, d0: number, y1: number, d1: number, h: number, t: number) => {
  const t2 = t * t,
    t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * y0 +
    (t3 - 2 * t2 + t) * h * d0 +
    (-2 * t3 + 3 * t2) * y1 +
    (t3 - t2) * h * d1
  );
};

/** Traces a ray (backwards, as the shader does) to the sky, the disc or the hole. */
export function traceMino(m: Mino, o: TraceOptions): Fate & { steps: number } {
  const { a, E, L, Q } = m;
  const rh = 1 + Math.sqrt(Math.max(1 - a * a, 0));
  const rph = 2 * (1 + Math.cos((2 / 3) * Math.acos(-a)));
  const omega = Math.sqrt(Q + L * L + a * a * E * E);
  let s = m.s.slice();
  let d = minoDeriv(m, s);
  for (let n = 0; n < (o.maxSteps ?? 2000); n++) {
    const [p, pp] = s;
    const [u, up] = [s[4], s[7]];
    // Inside the photon orbit and falling in (ρ growing): never gets back out, but it may still
    // meet gas that falls in below the disc.
    if (p * rph > 1 && pp > 0 && !(o.disc && p * o.disc[0] < 1)) return { kind: "hole", steps: n };
    if (p * rh * 1.01 > 1) return { kind: "hole", steps: n };
    const h = Math.min(
      o.hAngle / Math.max(omega, Math.abs(d[8])),
      (o.hRadial * Math.max(p, o.rhoMin)) / Math.max(Math.abs(pp), 1e-12),
    );
    const sn = minoStep(m, s, h);
    const dn = minoDeriv(m, sn);
    let hit = 2;
    if (sn[0] <= 0) {
      // Out to infinity within this step: where ρ = 0.
      hit = rootT(p, pp, sn[0], sn[1], h);
    }
    if (o.disc && u * sn[4] <= 0 && u !== sn[4]) {
      const t = rootT(u, up, sn[4], sn[7], h);
      if (t <= hit) {
        const rc = 1 / hermite(p, pp, sn[0], sn[1], h, t);
        if (rc >= o.disc[0] && rc <= o.disc[1]) return { kind: "disc", r: rc, steps: n };
      }
    }
    if (hit <= 1) {
      const f = [2, 3, 4].map((i) => hermite(s[i], d[i], sn[i], dn[i], h, hit));
      const l = Math.hypot(...f);
      const psi = hermite(s[8], d[8], sn[8], dn[8], h, hit);
      const [c, q] = [Math.cos(psi), Math.sin(psi)];
      const dir: [number, number, number] = [
        (c * f[0] - q * f[1]) / l,
        (q * f[0] + c * f[1]) / l,
        f[2] / l,
      ];
      return { kind: "sky", dir, steps: n };
    }
    s = sn;
    d = dn;
  }
  return { kind: "lost", steps: o.maxSteps ?? 2000 };
}
/** Where in [0, 1] the Hermite cubic through (y0, d0) and (y1, d1) over h crosses 0. */
function rootT(y0: number, d0: number, y1: number, d1: number, h: number): number {
  let t = y0 / (y0 - y1);
  for (let i = 0; i < 2; i++) {
    const f = hermite(y0, d0, y1, d1, h, t);
    const t2 = t * t;
    const df =
      (6 * t2 - 6 * t) * y0 +
      (3 * t2 - 4 * t + 1) * h * d0 +
      (-6 * t2 + 6 * t) * y1 +
      (3 * t2 - 2 * t) * h * d1;
    if (df !== 0) t = Math.max(0, Math.min(1, t - f / df));
  }
  return t;
}
