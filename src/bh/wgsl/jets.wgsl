// ---- Jets ----
// A jet is transparent, so a ray collects its light on the way and still ends on something else.
// The light comes from a thin sheath round the wall, the field line ψ = r^p (1 − |cos θ|) = r₊^p,
// with a brightness across it of sech²(y / thickness), y = (distance from the axis) / (the wall's) − 1
// to first order. Where y runs evenly along a piece of the ray, that has an exact integral, a
// difference of tanh. So no piece can step over the wall, and grazing rays stay finite.
var<private> glow: vec3f = vec3f(0.0);
// The share of the light from further on that gets through what the ray has passed (flow.wgsl).
var<private> clear: vec3f = vec3f(1.0);
// The thick flow fades in from the wall outwards over this share of the wall's radius.
const FUNNEL_EDGE: f32 = 0.3;

// What the jets' light depends on at a point of a ray.
struct JetPoint {
  rho: f32, // 1/r
  c: f32,   // cos θ
  s2: f32,  // sin² θ, on its own as 1 − c² loses digits near the axis
  kr: f32,  // Δ k_r of the backwards ray
  vz: f32,  // −sin θ k_θ
  t: f32,   // time against the camera's (Boyer–Lindquist), for the knots
  phi: f32, // azimuth, likewise
};

// y: how far outside the wall, as a share of its radius. x^(−p/2) from square roots, for p = 3/4.
fn wall_offset(rho: f32, c: f32, s2: f32) -> f32 {
  let q = inverseSqrt(sqrt(max(rho * P.body.x, 1e-7)));
  return q * sqrt(q * s2 / (1.0 + abs(c))) - 1.0;
}

// Roughly the sine of the wall's angle from the axis at 1/r = rho.
fn wall_sine(rho: f32) -> f32 {
  let open = min(sqrt(sqrt(pow(max(rho * P.body.x, 0.0), 3.0))), 1.0);
  return sqrt(open * (2.0 - open));
}

// The logarithm of cosh x, less |x| to keep digits.
fn log_cosh(x: f32) -> f32 {
  return log(0.5 + 0.5 * exp(-2.0 * abs(x)));
}

// The mean brightness across the sheath on a piece of a ray where y goes evenly from y0 to y1, and
// how far along (0 to 1) the middle of that light is. Far out a ray may follow the wall for long
// while the jet's light changes, so that taking it anywhere else would show.
fn sheath(y0: f32, y1: f32) -> vec2f {
  let width = P.jet_law.x;
  if (min(y0, y1) > 5.0 * width || max(y0, y1) < -5.0 * width) {
    return vec2f(0.0);
  }
  let dy = y1 - y0;
  if (abs(dy) < 0.02 * width) {
    let v = tanh(0.5 * (y0 + y1) / width);
    return vec2f(1.0 - v * v, 0.5);
  }
  let a = y0 / width;
  let b = y1 / width;
  let sum = tanh(b) - tanh(a);
  var middle = 0.5;
  if (abs(b - a) > 0.2) {
    // ∫ y sech² y dy = y tanh y − ln cosh y, whose |y| cancel.
    let first = b * tanh(b) - abs(b) - log_cosh(b) - (a * tanh(a) - abs(a) - log_cosh(a));
    middle = clamp((first / sum - a) / (b - a), 0.0, 1.0);
  }
  return vec2f(sum / (b - a), middle);
}

// Light that the middle of the sheath adds at q per Mino time, to a ray with these k_t and k_φ.
fn jet_light(q: JetPoint, kt: f32, kphi: f32) -> f32 {
  let r = 1.0 / q.rho;
  let at = (log(r) - P.jet_grid.x) * P.jet_grid.y;
  if (at < 0.0 || at >= P.jet.w - 1.0) {
    return 0.0;
  }
  let i = u32(at);
  let w = at - f32(i);
  let u = mix(jet_wall[i].u, jet_wall[i + 1u].u, w);
  let b = mix(jet_wall[i].b, jet_wall[i + 1u].b, w);
  let row = mix(jet_wall[i].light, jet_wall[i + 1u].light, w);
  var light = row.x;
  if (P.knots.x > 0.0 && row.w > 0.0) {
    light *= 1.0 + P.knots.x * row.w * knots_at(q.t - row.y, q.phi - row.z, q.c < 0.0);
  }
  let a = P.pos.w;
  let D = r * r - 2.0 * r + a * a;
  // The lower jet is the upper one's mirror image.
  let k = vec4f(kt / D, q.kr / D, -sign(q.c) * q.vz / sqrt(max(q.s2, 1e-8)), kphi / D);
  // The light's energy for the plasma, over that for the camera (1).
  let e = max(dot(k, u), 1e-4);
  let cosb = clamp(dot(k, b) / e, -1.0, 1.0);
  let alpha = P.jet_law.y;
  // Synchrotron light of electrons that move in all directions (η = 1) or mostly along the field.
  let field = pow(1.0 - cosb * cosb, 0.5 * (1.0 + alpha))
    * pow(1.0 + (P.jet_law.z - 1.0) * cosb * cosb, -0.5 - alpha);
  // A power law keeps its slope under any shift: only the brightness changes, by g^(2 + α).
  let shifted = P.shift.x > 0.5 && P.effects.y > 0.5;
  let beam = select(1.0, pow(e, -2.0 - alpha), shifted);
  return light * field * beam * (r * r + a * a * q.c * q.c);
}

// Light from the piece q0 to q1 of a ray, short and `span` long in Mino time.
fn jet_piece(q0: JetPoint, q1: JetPoint, span: f32, kt: f32, kphi: f32) {
  let on = sheath(wall_offset(q0.rho, q0.c, q0.s2), wall_offset(q1.rho, q1.c, q1.s2));
  if (on.x > 0.0) {
    var q: JetPoint;
    q.rho = mix(q0.rho, q1.rho, on.y);
    q.c = mix(q0.c, q1.c, on.y);
    q.s2 = mix(q0.s2, q1.s2, on.y);
    q.kr = mix(q0.kr, q1.kr, on.y);
    q.vz = mix(q0.vz, q1.vz, on.y);
    q.t = mix(q0.t, q1.t, on.y);
    // The angle may jump by 2π between the two.
    let turn = q1.phi - q0.phi;
    q.phi = q0.phi + on.y * (turn - 2.0 * PI_F * round(turn / (2.0 * PI_F)));
    glow += on.x * span * jet_light(q, kt, kphi) * clear;
  }
}

// The jets' view of a point x and momentum p in Kerr–Schild coordinates.
fn jet_point(x: vec3f, p: vec4f, a: f32) -> JetPoint {
  let fl = kerr_field(x, a);
  let r = fl.r;
  let w = vec3f(r * p.y + a * p.z, r * p.z - a * p.y, r * p.w);
  var q: JetPoint;
  q.rho = 1.0 / r;
  q.c = x.z / r;
  q.s2 = dot(x.xy, x.xy) / (r * r + a * a);
  q.kr = (r * r - 2.0 * r + a * a) * dot(fl.l, p.yzw) + 2.0 * r * p.x
    + a * (x.x * p.z - x.y * p.y);
  q.vz = w.z - dot(w, fl.l) * fl.l.z;
  q.phi = atan2(x.y, x.x) - atan2(a, r) - phi_shift(a, r);
  return q;
}
