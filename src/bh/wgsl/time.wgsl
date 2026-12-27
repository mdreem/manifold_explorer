// ---- The light's travel time ----
// Light needs time to get here, so every point of a ray is seen at another time ("slow light", Tsunetoe et
// al. 2025, arXiv:2512.02113). It counts for what moves: knots in the jets and streaks in the disc.

// Time along the ray so far against the camera's, Kerr–Schild; in mino.wgsl and schwarzschild.wgsl its slow part only.
var<private> ray_time: f32 = 0.0;
// The rate at which that slow part grows at the last step's end.
var<private> ray_rate: f32 = 0.0;

// The Kerr–Schild angle φ of a place x on the equator at radius r, x + iy = (r + ia) e^{iφ}.
fn ks_angle(x: vec3f, r: f32, a: f32) -> f32 {
  return atan2(x.y, x.x) - atan2(a, r);
}

// t − t_BL at r: ∫ 2r/Δ dr.
fn ks_ahead(r: f32, a: f32) -> f32 {
  let d = max(sqrt(max(1.0 - a * a, 0.0)), 1e-3);
  let p = 1.0 + d;
  let q = 1.0 - d;
  return (p * log(abs(r - p) + 1e-6) - q * log(abs(r - q) + 1e-6)) / d;
}

// k^t (Kerr–Schild) of a momentum p.
fn upper_t(x: vec3f, p: vec4f, a: f32) -> f32 {
  let fl = kerr_field(x, a);
  return -p.x + fl.f * (dot(fl.l, p.yzw) - p.x);
}

// In Mino time λ the time grows as r², too fast to add up in long steps. But most of it is known: with
// ρ = 1/r and q = −ρ′/ρ, light in flat space has t = q/E, and gravity adds 2 asinh(q/b) far out. The
// derivative of that is taken off, and what is left ("slow") is smooth.
fn time_scale(c: MinoC) -> f32 {
  return max(sqrt(max(c.K, 0.0)) / max(abs(c.E), 1e-6), 0.1);
}

fn far_time(c: MinoC, rho: vec2f) -> f32 {
  let q = -rho.y / (max(rho.x, 1e-6) * c.E);
  let x = abs(q) / time_scale(c);
  return q + 2.0 * sign(q) * log(x + sqrt(x * x + 1.0));
}

// dt_BL/dλ less the derivative of far_time, at ρ (and ρ′) and u = cos θ.
fn slow_time_rate(c: MinoC, rho: vec2f, u: f32) -> f32 {
  let a = c.a;
  let p = max(rho.x, 1e-6);
  let p2 = p * p;
  let D = 1.0 - 2.0 * p + a * a * p2;
  let g = c.E * a * a - a * c.L;
  // With P = E + g ρ², R = P² − ρ² D K and ρ″ = 2 g ρ P − K ρ (1 − 3ρ + 2a²ρ²).
  let slow = (2.0 * c.E / p + g + a * a * g * p2) / D + a * c.L - a * a * c.E * (1.0 - u * u)
    + (c.K * p * (1.0 - a * a * p) + g * g * p2) / c.E;
  let P = c.E + g * p2;
  let dq = (P * P / p2 - c.K * p + c.K * a * a * p2 - 2.0 * g * P) / c.E;
  let q = rho.y / (p * c.E);
  let b = time_scale(c);
  return slow - 2.0 * dq / sqrt(q * q + b * b);
}

// Follows the slow part over a step h long in Mino time, by Simpson's rule, given ρ, ρ′ and cos θ halfway
// and at the end. Returns it and its rate at both ends.
fn pass_time(c: MinoC, h: f32, half: vec3f, end: vec3f) -> vec4f {
  let t0 = ray_time;
  let r0 = ray_rate;
  let r1 = slow_time_rate(c, half.xy, half.z);
  ray_rate = slow_time_rate(c, end.xy, end.z);
  ray_time += h / 6.0 * (r0 + 4.0 * r1 + ray_rate);
  return vec4f(t0, r0, ray_time, ray_rate);
}

// The time (Kerr–Schild) at the share t of such a step, where the ray has ρ and ρ′.
fn time_at(c: MinoC, w: vec4f, h: f32, t: f32, rho: vec2f) -> f32 {
  return herm(w.x, w.y, w.z, w.w, h, t) + far_time(c, rho) + ks_ahead(1.0 / rho.x, c.a);
}

// At the camera the time is 0.
fn start_time(c: MinoC, rho: vec2f, u: f32) {
  ray_rate = slow_time_rate(c, rho, u);
  ray_time = -ks_ahead(1.0 / rho.x, c.a) - far_time(c, rho);
}
