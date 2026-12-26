// ---- Knots in the jets ----
// Bright patches of the wall that go with the plasma (src/bh/knots.ts). Light needs time to get here,
// so every point of a ray is seen at another time, and the plasma is nearly as fast as light. That is
// why the time along the ray is needed ("slow light", Tsunetoe et al. 2025, arXiv:2512.02113), and why
// knots coming towards you seem faster than light.

// Time along the ray so far against the camera's, Kerr–Schild; in mino-glow.wgsl its slow part only.
var<private> ray_time: f32 = 0.0;
// The rate at which that slow part grows at the last step's end.
var<private> ray_rate: f32 = 0.0;

// As in src/bh/knots.ts, and the half-lengths after which a knot is too faint to see.
const KNOT_UNEVEN: f32 = 0.3;
const KNOT_END: f32 = 4.5;

// How bright the knots are that belong to plasma of this age (time against the camera's, less its time
// on the way) and angle, 1 in the middle of one. Half-lengths and half-widths are standard deviations.
fn knots_at(age: f32, angle: f32, lower_jet: bool) -> f32 {
  let every = P.knots.y;
  let beat = (P.proj.w + age) / every;
  let count = i32(arrayLength(&knot_list));
  // Only the few that can reach here: a knot comes at most KNOT_UNEVEN early or late.
  let near = KNOT_UNEVEN + KNOT_END * P.knots.z / every;
  let first = i32(ceil(beat - min(near, 3.0)));
  let last = i32(floor(beat + min(near, 2.0)));
  var sum = 0.0;
  for (var n = first; n <= last; n++) {
    let both = knot_list[((n % count) + count) % count];
    let knot = select(both.xy, both.zw, lower_jet);
    let late = (beat - f32(n) - knot.x) * every / P.knots.z;
    let round = (1.0 - cos(angle - knot.y)) / (P.knots.w * P.knots.w);
    sum += exp(-0.5 * late * late - round);
  }
  return sum;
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
