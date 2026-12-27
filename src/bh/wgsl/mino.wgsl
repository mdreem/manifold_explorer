// ---- Kerr through Carter's constant (CPU reference and derivation: src/bh/mino.ts) ----
// Besides E = −p_t and L = p_φ, Kerr null geodesics keep Carter's constant Q, and in Mino time
// the radial and polar motions decouple into 1D motions with polynomial forces: ρ = 1/r on a
// line, and the polar direction m as a particle on the unit sphere, which passes the poles
// smoothly (φ itself does not). A few multiply-adds per stage, and the constants hold exactly.
// Steps: at most MINO_HA in angle, and ρ changes by at most MINO_HR · max(ρ, MINO_RMIN).
const MINO_HA: f32 = 0.3;
const MINO_HR: f32 = 0.5;
const MINO_RMIN: f32 = 0.05;
// With jets a step is looked at in JET_LOOKS parts, and one that
// comes within JET_NEAR of the wall (as a share of its radius) is cut into JET_PIECES. Far out, where
// jets are narrow and steps long, it takes JET_PIECES_FAR.
const JET_LOOKS: i32 = 3;
const JET_PIECES: i32 = 4;
const JET_PIECES_FAR: i32 = 8;
const JET_NEAR: f32 = 0.6;
// Places per such part at which the thick flow's light is taken.
const FLOW_PIECES: i32 = 1;

struct MinoC {
  a: f32,
  E: f32,
  L: f32,
  K: f32,     // Q + (L − aE)²
  w0: f32,    // Q + L²
  ae2: f32,   // a²E²
};

struct MinoS {
  rho: vec2f, // ρ, dρ/dλ
  m: vec3f,   // (sin θ cos φ_L, sin θ sin φ_L, cos θ), φ_L the L/sin²θ part of φ
  v: vec3f,   // dm/dλ
  psi: f32,   // φ − φ_L
};

// d²ρ/dλ², half the slope of radial_pot.
fn radial_force(c: MinoC, p: f32) -> f32 {
  let g = c.E * c.a * c.a - c.a * c.L;
  let p2 = p * p;
  return 2.0 * p * g * (c.E + g * p2) - c.K * p * (1.0 - 3.0 * p + 2.0 * c.a * c.a * p2);
}

// (ρ, ρ′) after a step, moved the shortest way back to ρ′² = radial_pot(ρ), with ρ in units of ρ′/ω.
// Setting ρ′ to the root alone fails where a ray turns round: there ρ′ is near 0, and the root makes
// a tiny error of ρ a large one of ρ′, which showed as arcs in the sky.
fn on_radial(c: MinoC, rho: vec2f) -> vec2f {
  let force = radial_force(c, rho.x);
  let w2 = max(c.w0 + c.ae2, 1e-12);
  let off = rho.y * rho.y - radial_pot(c, rho.x);
  let g = clamp(0.5 * off / max(force * force / w2 + rho.y * rho.y, 1e-20), -1.0, 1.0);
  return rho + g * vec2f(force / w2, -rho.y);
}

fn mino_deriv(c: MinoC, s: MinoS) -> MinoS {
  let a = c.a;
  let p = s.rho.x;
  let p2 = p * p;
  let P = c.E * (1.0 + a * a * p2) - a * c.L * p2;
  let D = 1.0 - 2.0 * p + a * a * p2;
  let u = s.m.z;
  let w = c.w0 + 2.0 * c.ae2 * u * u;
  var o: MinoS;
  o.rho = vec2f(s.rho.y, radial_force(c, p));
  o.m = s.v;
  o.v = vec3f(0.0, 0.0, c.ae2 * u) - w * s.m;
  o.psi = a * P / D - a * c.E;
  return o;
}

fn mino_add(s: MinoS, h: f32, d: MinoS) -> MinoS {
  var o: MinoS;
  o.rho = s.rho + h * d.rho;
  o.m = s.m + h * d.m;
  o.v = s.v + h * d.v;
  o.psi = s.psi + h * d.psi;
  return o;
}

fn radial_pot(c: MinoC, p: f32) -> f32 {
  let a = c.a;
  let P = c.E * (1.0 + a * a * p * p) - a * c.L * p * p;
  return P * P - p * p * (1.0 - 2.0 * p + a * a * p * p) * c.K;
}

fn herm(y0: f32, d0: f32, y1: f32, d1: f32, h: f32, t: f32) -> f32 {
  let t2 = t * t;
  let t3 = t2 * t;
  return (2.0 * t3 - 3.0 * t2 + 1.0) * y0 + (t3 - 2.0 * t2 + t) * h * d0
    + (-2.0 * t3 + 3.0 * t2) * y1 + (t3 - t2) * h * d1;
}

// Where in [0, 1] the Hermite cubic through (y0, d0), (y1, d1) over h crosses 0.
fn herm_root(y0: f32, d0: f32, y1: f32, d1: f32, h: f32) -> f32 {
  var t = y0 / (y0 - y1);
  for (var i = 0; i < 2; i++) {
    let f = herm(y0, d0, y1, d1, h, t);
    let t2 = t * t;
    let df = (6.0 * t2 - 6.0 * t) * (y0 - y1) + (3.0 * t2 - 4.0 * t + 1.0) * h * d0
      + (3.0 * t2 - 2.0 * t) * h * d1;
    if (df != 0.0) {
      t = clamp(t - f / df, 0.0, 1.0);
    }
  }
  return t;
}

// Φ(r) = ∫_∞^r a/Δ dr: φ_KS = φ_BL + Φ(r).
fn phi_shift(a: f32, r: f32) -> f32 {
  let d = sqrt(max(1.0 - a * a, 0.0));
  if (d < 1e-3) {
    return -a / (r - 1.0);
  }
  return a / (2.0 * d) * log(abs((r - 1.0 - d) / (r - 1.0 + d)));
}

struct MinoStart {
  c: MinoC,
  Q: f32,
  m: vec3f,
  v: vec3f,
};

// The constants and the polar motion of a ray at x with covariant momentum p.
fn mino_start(x: vec3f, p: vec4f, a: f32) -> MinoStart {
  // No 1/sin θ or 1/Δ, so this holds on the spin axis. The polar direction m = (sin θ cos φ̃,
  // sin θ sin φ̃, cos θ) is the Kerr–Schild l, and dm/dλ is w's part tangent to it. Near the axis
  // sin θ = |x_xy| / √(r² + a²) avoids the f32 cancellation in √(1 − cos²θ).
  let r = bl_radius(x, a);
  let ct = x.z / r;
  var st = sqrt(max(1.0 - ct * ct, 0.0));
  if (st < 0.1) {
    st = length(x.xy) / sqrt(r * r + a * a);
  }
  let pk = atan2(x.y, x.x) - atan2(a, r);
  var c: MinoC;
  c.a = a;
  c.E = -p.x;
  c.L = x.x * p.z - x.y * p.y;
  c.ae2 = a * a * c.E * c.E;
  var s: MinoStart;
  s.m = vec3f(st * cos(pk), st * sin(pk), ct);
  let w = vec3f(r * p.y + a * p.z, r * p.z - a * p.y, r * p.w);
  s.v = w - dot(w, s.m) * s.m;
  // Q = p_θ² + cos²θ (L²/sin²θ − a²E²), with p_θ = −v_z/sin θ. Near the axis sin θ → 0, but
  // there L² ≤ |v|² sin²θ is small and Q = |v|² − L² − a²E² cos²θ loses nothing.
  let u = s.m.z;
  let sig = dot(s.m.xy, s.m.xy);
  var Q = dot(s.v, s.v) - c.L * c.L - c.ae2 * u * u;
  if (sig > 0.1) {
    Q = (s.v.z * s.v.z + u * u * c.L * c.L) / sig - c.ae2 * u * u;
  }
  c.w0 = Q + c.L * c.L;
  c.K = Q + (c.L - a * c.E) * (c.L - a * c.E);
  s.c = c;
  s.Q = Q;
  return s;
}

// Where a ray heading outwards from radius r turns back, or 0 if it gets away to infinity
// (derivation: turningRadius in src/bh/mino.ts). Needs E > 0.
fn turning_radius(c: MinoC, Q: f32, r: f32) -> f32 {
  let a = c.a;
  let E = max(c.E, 1e-4);
  let l = c.L / E;
  let eta = Q / (E * E);
  let kp = 0.5 * (a * a - l * l - eta);
  let kq = 0.5 * (eta + (l - a) * (l - a));
  if (kp >= 0.0) {
    return 0.0;
  }
  let w = sqrt(-kp / 3.0);
  let cs = 1.5 * kq / (kp * w);
  if (cs < -1.0) {
    return 0.0;
  }
  var hi = 2.0 * w * cos(acos(min(cs, 1.0)) / 3.0);
  var lo = max(r, P.body.x);
  if (hi <= lo || ((hi * hi + 2.0 * kp) * hi + 4.0 * kq) * hi - a * a * eta >= 0.0) {
    return 0.0;
  }
  for (var i = 0; i < 20; i++) {
    let mid = 0.5 * (lo + hi);
    if (((mid * mid + 2.0 * kp) * mid + 4.0 * kq) * mid - a * a * eta < 0.0) {
      hi = mid;
    } else {
      lo = mid;
    }
  }
  return hi;
}

// A ray from a camera outside the horizon of a hole (no star), p covariant in Kerr–Schild.
fn trace_mino(x: vec3f, p: vec4f, a: f32) -> Seen {
  let r = bl_radius(x, a);
  let start = mino_start(x, p, a);
  let c = start.c;
  var s: MinoS;
  s.m = start.m;
  s.v = start.v;
  let D = r * r - 2.0 * r + a * a;
  s.rho = vec2f(1.0 / r, -(D * dot(s.m, p.yzw) + 2.0 * r * p.x + a * c.L) / (r * r));
  s.psi = -phi_shift(a, r);
  if (TIMED) {
    start_time(c, s.rho, s.m.z);
  }
  let rh = P.body.x;
  let r_ph = 2.0 * (1.0 + cos(2.0 / 3.0 * acos(-a)));
  let omega = sqrt(max(c.w0 + c.ae2, 1e-12));
  let on_disc = P.disc.z > 0.5;
  let max_steps = i32(P.steps.x);
  var d1 = mino_deriv(c, s);
  for (var i = 0; i < max_steps; i++) {
    // Inside the photon orbit and heading in, it never gets back out. But there is gas down there.
    if ((!GLOWING && s.rho.x * r_ph > 1.0 && s.rho.y > 0.0 && !gas_below(1.0 / s.rho.x))
      || s.rho.x * rh * 1.01 > 1.0) {
      return lit(vec3f(0.0));
    }
    // Far out a jet is narrow: smaller steps the closer to the axis, down to the jet's width.
    let turn = select(1.0, min(max(length(s.m.xy), wall_sine(s.rho.x)) / MINO_HA, 1.0), JETS);
    let h = finer() * min(MINO_HA / max(omega / turn, abs(d1.psi)),
      MINO_HR * max(s.rho.x, select(MINO_RMIN, P.jet_grid.z, GLOWING)) / max(abs(s.rho.y), 1e-12));
    let k2 = mino_deriv(c, mino_add(s, 0.5 * h, d1));
    let k3 = mino_deriv(c, mino_add(s, 0.5 * h, k2));
    let k4 = mino_deriv(c, mino_add(s, h, k3));
    var sn = mino_add(s, h / 6.0, d1);
    sn = mino_add(sn, h / 3.0, k2);
    sn = mino_add(sn, h / 3.0, k3);
    sn = mino_add(sn, h / 6.0, k4);
    // Back onto the constraints, keeping signs: the constants stay exact.
    // m / |m| with sqrt: normalize() is ~1e-4 off on SwiftShader, enough to move stars.
    sn.m = sn.m / sqrt(dot(sn.m, sn.m));
    let vt = sn.v - dot(sn.m, sn.v) * sn.m;
    sn.v = vt * (sqrt(max(c.w0 + c.ae2 * sn.m.z * sn.m.z, 0.0)) / max(length(vt), 1e-12));
    sn.rho = on_radial(c, sn.rho);
    let dn = mino_deriv(c, sn);
    var w = vec4f(0.0);
    if (TIMED) {
      let half = vec3f(max(herm(s.rho.x, s.rho.y, sn.rho.x, sn.rho.y, h, 0.5), 1e-6),
        herm(s.rho.y, d1.rho.y, sn.rho.y, dn.rho.y, h, 0.5), herm(s.m.z, s.v.z, sn.m.z, sn.v.z, h, 0.5));
      w = pass_time(c, h, half, vec3f(sn.rho, sn.m.z));
    }
    var hit = 2.0;
    if (sn.rho.x <= 0.0) {
      hit = herm_root(s.rho.x, s.rho.y, sn.rho.x, sn.rho.y, h);
    }
    if (on_disc && s.m.z * sn.m.z <= 0.0 && s.m.z != sn.m.z) {
      let t = herm_root(s.m.z, s.v.z, sn.m.z, sn.v.z, h);
      if (t <= hit) {
        let rc = 1.0 / herm(s.rho.x, s.rho.y, sn.rho.x, sn.rho.y, h, t);
        if (rc >= P.disc.x && rc <= P.disc.y) {
          // The disc's mean light depends on r and the constants only (it is axisymmetric). On the
          // equator Q = p_θ², and p_θ = −r p_z.
          let xc = vec3f(sqrt(rc * rc + a * a), 0.0, 0.0);
          let pz = sqrt(max(c.w0 - c.L * c.L, 0.0)) / rc;
          // Δ p_r is −ρ′ / ρ² in Boyer–Lindquist coordinates.
          let slope = herm(s.rho.y, d1.rho.y, sn.rho.y, dn.rho.y, h, t);
          let pr = (-slope * rc * rc - 2.0 * rc * p.x - a * c.L)
            / max(rc * rc - 2.0 * rc + a * a, 1e-3);
          var when = vec2f(0.0);
          if (STREAKS) {
            let angle = atan2(herm(s.m.y, s.v.y, sn.m.y, sn.v.y, h, t), herm(s.m.x, s.v.x, sn.m.x, sn.v.x, h, t))
              + herm(s.psi, d1.psi, sn.psi, dn.psi, h, t) + phi_shift(a, rc);
            when = vec2f(angle, time_at(c, w, h, t, vec2f(1.0 / rc, slope)));
          }
          let dl = disc_light(xc, rc, p.x, c.L, pz, pr, a, when);
          if (dl.w > 0.5) {
            if (GLOWING) {
              mino_glow(c, s, d1, sn, dn, h, w, t);
            }
            return lit(dl.rgb);
          }
        }
      }
    }
    if (GLOWING) {
      mino_glow(c, s, d1, sn, dn, h, w, min(hit, 1.0));
    }
    if (hit <= 1.0) {
      let mf = normalize(vec3f(herm(s.m.x, s.v.x, sn.m.x, sn.v.x, h, hit),
        herm(s.m.y, s.v.y, sn.m.y, sn.v.y, h, hit), herm(s.m.z, s.v.z, sn.m.z, sn.v.z, h, hit)));
      let psi = herm(s.psi, d1.psi, sn.psi, dn.psi, h, hit);
      let cs = cos(psi);
      let sn_ = sin(psi);
      return sky_at(vec3f(cs * mf.x - sn_ * mf.y, sn_ * mf.x + cs * mf.y, mf.z));
    }
    s = sn;
    d1 = dn;
  }
  // Out of steps, as for rays winding near the photon orbit: heading out, take the direction
  // the ray has now, as the general tracer does.
  if (s.rho.y < 0.0 && s.rho.x * r_ph < 1.0) {
    let cs = cos(s.psi);
    let sn_ = sin(s.psi);
    return sky_at(vec3f(cs * s.m.x - sn_ * s.m.y, sn_ * s.m.x + cs * s.m.y, s.m.z));
  }
  return lit(vec3f(0.0));
}
