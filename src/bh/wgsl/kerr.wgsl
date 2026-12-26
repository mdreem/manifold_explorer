// Per-pixel null geodesics in Kerr–Schild coordinates (M = 1), traced backwards from the
// camera: the same Hamiltonian and hand-derived forces as src/bh/kerr.ts, in f32, with RK4 and
// a step that grows with r. A ray ends at the horizon (or a star's surface), on the thin disc
// in the equatorial plane, or far out, where it picks up the sky.
// Two fast paths use the symmetries instead: a = 0 the Binet equation in the orbit plane
// (trace_schwarzschild), and a hole seen from outside the horizon Carter's constant and Mino
// time (trace_mino). The general 3D tracer is left for cameras inside the horizon and stars.

struct Params {
  pos: vec4f,    // camera x, y, z; spin a
  // Camera tetrad, contravariant (t, x, y, z): e0 = 4-velocity. It may be boosted against the
  // ship's own frame (src/math/boost.ts): aberration then comes from the ray directions and
  // the Doppler shift from the energies measured against e0.
  e0: vec4f,
  e1: vec4f,     // right
  e2: vec4f,     // up
  e3: vec4f,     // back
  proj: vec4f,   // fx, fy, pixel angle (rad), time
  disc: vec4f,   // r_in, r_out, disc (0 none, 1 even, 2 limb-darkened), T(r) table count
  body: vec4f,   // horizon r+, surface radius (0: black hole), surface T (K), exposure
  steps: vec4f,  // max steps, step scale, escape radius, sky (0 stars, 1 grid)
  shift: vec4f,  // redshift on (1/0), disc brightness, star brightness, sky brightness
  ship_u: vec4f, // the ship's own (unboosted) 4-velocity: equals e0 when there is no boost
  effects: vec4f, // 1 with, 0 without: the bending of light, the change in brightness with g
  jet: vec4f,    // colour times brightness of the jets' light; rows in the table `jet_wall`
  jet_law: vec4f,  // half thickness of the sheath, −(slope of the spectrum), the electrons' η
  jet_grid: vec4f, // table: ln r of the first row, rows per ln r
  plunge: vec4f, // the ISCO's radius, energy and angular momentum: the gas inside it keeps those
  flow: vec4f,   // the thick flow: brightness (0: none); then as jet_grid; rows in the table
};

@group(0) @binding(0) var<uniform> P: Params;

// Step length h = stepScale · r · near · far / |dx/dλ|, with values found by hill climbing
// (bench/hill.mjs) against tiny steps traced out to r = 3000 M, then given margin:
//   near = clamp(NEAR_K (r − r₊), NEAR_LO, 1) shortens steps close to the horizon;
//   far = min((r / 10)^GROW, GROW_CAP) lengthens them where the field is weak, ~ M / r.
const NEAR_LO: f32 = 0.2;
const NEAR_K: f32 = 0.7;
const GROW: f32 = 1.25;
const GROW_CAP: f32 = 3.0;
// Binet step: at most BINET_H in angle (rad), and at most BINET_U · u in u; rays heading out
// past r = BINET_R (and the disc) go straight on.
const BINET_H: f32 = 0.3;
const BINET_U: f32 = 0.5;
const BINET_R: f32 = 100.0;
const PI_F: f32 = 3.14159265358979;

// Set per pipeline: a = 0 uses the much cheaper Schwarzschild field, folded at compile time.
override SCHWARZSCHILD: bool = false;
// Set per pipeline: with the jets of a spinning hole (src/bh/jet.ts).
override JETS: bool = false;
// Set per pipeline: with the thick, hot flow round a hole (src/bh/flow.ts).
override FLOW: bool = false;
// Something transparent that glows, so that a ray has to be followed to its very end.
override GLOWING: bool = JETS || FLOW;
// Linear sRGB of black-body light, 256 entries evenly in log T from 500 K to 100 000 K.
@group(0) @binding(1) var<storage, read> blackbody: array<vec4f>;
// Disc temperature (K) at radii evenly spaced in ln r from r_in to r_out.
@group(0) @binding(2) var<storage, read> disc_t: array<f32>;
// The plasma on the jets' wall, evenly in ln r (jetTable in src/bh/jet.ts).
struct JetRow {
  u: vec4f, // velocity (t, r, θ, φ), Boyer–Lindquist, with the t and φ parts times Δ
  b: vec4f, // unit vector along the magnetic field in the plasma's frame, likewise
  light: vec4f, // light per length, seen across the field
};
@group(0) @binding(3) var<storage, read> jet_wall: array<JetRow>;
// The thick flow, evenly in ln r (flowTable in src/bh/flow.ts).
struct FlowRow {
  // u^r and dφ/dt (Boyer–Lindquist), ln of its light's critical frequency (Hz), width over cos θ.
  gas: vec4f,
  light: vec4f, // light per length in the equator's plane
};
@group(0) @binding(4) var<storage, read> flow_gas: array<FlowRow>;
// Linear sRGB of synchrotron light from hot electrons, evenly in ln of its critical frequency.
@group(0) @binding(5) var<storage, read> synchrotron: array<vec4f>;
const HUE_LO: f32 = 27.6310211; // ln 10¹²
const HUE_HI: f32 = 41.4465317; // ln 10¹⁸

#include "render/light"
#include "render/stars"

struct VsOut {
  @builtin(position) clip: vec4f,
  @location(0) ndc: vec2f,
};

@vertex
fn vs(@builtin(vertex_index) i: u32) -> VsOut {
  // One triangle covering the screen.
  let xy = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
  var o: VsOut;
  o.clip = vec4f(xy, 0.0, 1.0);
  o.ndc = xy;
  return o;
}

fn bl_radius(x: vec3f, a: f32) -> f32 {
  let rho2 = dot(x, x);
  let b = rho2 - a * a;
  return sqrt(0.5 * (b + sqrt(b * b + 4.0 * a * a * x.z * x.z)));
}

struct Field {
  r: f32,
  f: f32,
  l: vec3f,
};

fn kerr_field(x: vec3f, a: f32) -> Field {
  if (SCHWARZSCHILD) {
    let r = length(x);
    var o: Field;
    o.r = r;
    o.f = 2.0 / r;
    o.l = x / r;
    return o;
  }
  let r = bl_radius(x, a);
  let s = r * r + a * a;
  var o: Field;
  o.r = r;
  o.f = 2.0 * r * r * r / (r * r * r * r + a * a * x.z * x.z);
  o.l = vec3f((r * x.x + a * x.y) / s, (r * x.y - a * x.x) / s, x.z / r);
  return o;
}

// p_μ = g_μν v^ν for g = η + f l l, l_μ = (1, l).
fn lower(v: vec4f, fl: Field) -> vec4f {
  let lv = v.x + dot(fl.l, v.yzw);
  return vec4f(-v.x, v.yzw) + fl.f * lv * vec4f(1.0, fl.l);
}

struct Deriv {
  dx: vec3f,  // dx^i/dλ
  dp: vec3f,  // dp_i/dλ (p_t is conserved)
  r: f32,
  gr: vec3f,  // ∇r, so that dot(gr, dx) = dr/dλ
};

// a = 0: r = |x|, f = 2/r, l = x/r, so ∂f = −2x/r³ and ∂_i(l·p) = (p_i − l_i l·p)/r.
fn deriv0(x: vec3f, p: vec4f) -> Deriv {
  let ir = inverseSqrt(dot(x, x));
  let l = x * ir;
  let f = 2.0 * ir;
  let lp = dot(l, p.yzw);
  let L = -p.x + lp;
  var o: Deriv;
  o.r = 1.0 / ir;
  o.gr = l;
  o.dx = p.yzw - f * L * l;
  o.dp = -L * L * ir * ir * l + f * L * ir * (p.yzw - l * lp);
  return o;
}

// Hamilton's equations for H = ½(η^μν p_μ p_ν − f L²), L = −p_t + l·p.
fn deriv(x: vec3f, p: vec4f, a: f32) -> Deriv {
  if (SCHWARZSCHILD) {
    return deriv0(x, p);
  }
  let fl = kerr_field(x, a);
  let r = fl.r;
  let f = fl.f;
  let a2 = a * a;
  let r2 = r * r;
  let den = r * (2.0 * r2 - dot(x, x) + a2);
  let dr = vec3f(x.x * r2, x.y * r2, x.z * r2 + a2 * x.z) / den;
  let q = r2 * r2 + a2 * x.z * x.z;
  let df = f * (3.0 * dr / r - (4.0 * r * r2 * dr + vec3f(0.0, 0.0, 2.0 * a2 * x.z)) / q);
  let s = r2 + a2;
  let nx = r * x.x + a * x.y;
  let ny = r * x.y - a * x.x;
  let ds = 2.0 * r * dr;
  // ∂l_j/∂x_i as columns per i: dlx[i] = ∂l_x/∂x_i, etc.
  let dnx = dr * x.x + vec3f(r, a, 0.0);
  let dny = dr * x.y + vec3f(-a, r, 0.0);
  let dlx = (dnx * s - nx * ds) / (s * s);
  let dly = (dny * s - ny * ds) / (s * s);
  let dlz = vec3f(0.0, 0.0, 1.0 / r) - x.z * dr / r2;
  let L = -p.x + dot(fl.l, p.yzw);
  var o: Deriv;
  o.r = r;
  o.gr = dr;
  o.dx = p.yzw - f * L * fl.l;
  let dL = p.y * dlx + p.z * dly + p.w * dlz;
  o.dp = 0.5 * L * L * df + f * L * dL;
  return o;
}

fn disc_temperature(r: f32) -> f32 {
  let n = u32(P.disc.w);
  let u = clamp(log(r / P.disc.x) / log(P.disc.y / P.disc.x), 0.0, 1.0) * f32(n - 1u);
  let i = u32(floor(u));
  let j = min(i + 1u, n - 1u);
  return mix(disc_t[i], disc_t[j], u - f32(i));
}

// What a ray ends on: light of colour `c`, or, where `d` is not zero, the sky in direction d.
// The sky is coloured last, in fs, once neighbouring pixels' directions can be compared.
struct Seen {
  c: vec3f,
  d: vec3f,
};

fn lit(c: vec3f) -> Seen {
  return Seen(c, vec3f(0.0));
}

fn sky_at(d: vec3f) -> Seen {
  return Seen(vec3f(0.0), d);
}

// ---- Jets ----
// A jet is transparent, so a ray collects its light on the way and still ends on something else.
// The light comes from a thin sheath round the wall, the field line ψ = r^p (1 − |cos θ|) = r₊^p,
// with a brightness across it of sech²(y / thickness), y = (distance from the axis) / (the wall's) − 1
// to first order. Where y runs evenly along a piece of the ray, that has an exact integral, a
// difference of tanh. So no piece can step over the wall, and grazing rays stay finite.
var<private> glow: f32 = 0.0;
// The thick flow fades in from the wall outwards over this share of the wall's radius.
const FUNNEL_EDGE: f32 = 0.3;

// What the jets' light depends on at a point of a ray.
struct JetPoint {
  rho: f32, // 1/r
  c: f32,   // cos θ
  s2: f32,  // sin² θ, on its own as 1 − c² loses digits near the axis
  kr: f32,  // Δ k_r of the backwards ray
  vz: f32,  // −sin θ k_θ
};

// y: how far outside the wall, as a share of its radius. x^(−p/2) from square roots, for p = 3/4.
fn wall_offset(rho: f32, c: f32, s2: f32) -> f32 {
  let q = inverseSqrt(sqrt(max(rho * P.body.x, 1e-5)));
  return q * sqrt(q * s2 / (1.0 + abs(c))) - 1.0;
}

// The mean brightness across the sheath on a piece of a ray where y goes evenly from y0 to y1, and
// how far along (0 to 1) it comes nearest to the wall.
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
  return vec2f(width * (tanh(y1 / width) - tanh(y0 / width)) / dy, clamp(-y0 / dy, 0.0, 1.0));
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
  let light = mix(jet_wall[i].light.x, jet_wall[i + 1u].light.x, w);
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
    glow += on.x * span * jet_light(q, kt, kphi);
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
  return q;
}

// ---- The thick flow ----
// Hot gas on both sides of the equator, down to the horizon. It is transparent as well, but fills
// space evenly enough to be added up at a few places per step.
var<private> haze: vec3f = vec3f(0.0);

fn synchrotron_rgb(ln_critical: f32) -> vec3f {
  let n = arrayLength(&synchrotron);
  let at = clamp((ln_critical - HUE_LO) / (HUE_HI - HUE_LO), 0.0, 1.0) * f32(n - 1u);
  let i = min(u32(at), n - 2u);
  return mix(synchrotron[i].rgb, synchrotron[i + 1u].rgb, at - f32(i));
}

// Adds the gas's light on a piece of a ray round q, `span` long in Mino time.
fn flow_piece(q: JetPoint, span: f32, kt: f32, kphi: f32) {
  let r = 1.0 / q.rho;
  let at = (log(r) - P.flow.y) * P.flow.z;
  if (at < 0.0 || at >= P.flow.w - 1.0) {
    return;
  }
  let i = u32(at);
  let w = at - f32(i);
  let gas = mix(flow_gas[i].gas, flow_gas[i + 1u].gas, w);
  let high = q.c / gas.w;
  // The jets' field keeps the gas out of the funnel round the axis.
  let open = smoothstep(0.0, FUNNEL_EDGE, wall_offset(q.rho, q.c, q.s2));
  if (abs(high) > 4.0 || open == 0.0) {
    return;
  }
  let a = P.pos.w;
  let s = r * r + a * a;
  let D = s - 2.0 * r;
  let sigma = r * r + a * a * q.c * q.c;
  let A = s * s - a * a * D * q.s2;
  let slip = gas.y - 2.0 * a * r / A;
  let ut = sqrt((1.0 + sigma / D * gas.x * gas.x)
    / max(sigma * D / A - A * q.s2 / sigma * slip * slip, 1e-7));
  // The light's energy for the camera (1) over that for the gas.
  let g = 1.0 / max(ut * (kt + gas.y * kphi) + gas.x * q.kr / D, 1e-3);
  let light = mix(flow_gas[i].light.x, flow_gas[i + 1u].light.x, w)
    * exp(-0.5 * high * high) * open * sigma * span;
  if (P.shift.x < 0.5) {
    haze += light * synchrotron_rgb(gas.z);
    return;
  }
  // Seen shifted by g the light keeps its shape, with its critical frequency times g.
  let c = synchrotron_rgb(gas.z + log(g));
  if (P.effects.y > 0.5) {
    haze += light * g * c;
  } else {
    let y = vec3f(0.2126, 0.7152, 0.0722);
    haze += light * c * min(dot(synchrotron_rgb(gas.z), y) / max(dot(c, y), 1e-12), 1e4);
  }
}

// What glows on the short piece q0 to q1 of a ray, `span` long in Mino time.
fn glow_piece(q0: JetPoint, q1: JetPoint, span: f32, kt: f32, kphi: f32) {
  if (JETS) {
    jet_piece(q0, q1, span, kt, kphi);
  }
  if (FLOW) {
    var q: JetPoint;
    q.rho = 0.5 * (q0.rho + q1.rho);
    q.c = 0.5 * (q0.c + q1.c);
    q.s2 = 0.5 * (q0.s2 + q1.s2);
    q.kr = 0.5 * (q0.kr + q1.kr);
    q.vz = 0.5 * (q0.vz + q1.vz);
    flow_piece(q, span, kt, kphi);
  }
}

fn grid(d: vec3f) -> vec3f {
  let theta = acos(clamp(d.z, -1.0, 1.0));
  let phi = atan2(d.y, d.x);
  let cu = floor(phi / (3.14159265 / 12.0));
  let cv = floor(theta / (3.14159265 / 12.0));
  let checker = (i32(cu) + i32(cv)) & 1;
  let base = select(vec3f(0.08, 0.1, 0.16), vec3f(0.25, 0.3, 0.42), checker == 1);
  // Mark the +x direction (away from the hole on the start axis) and the poles.
  var c = base;
  if (d.z > 0.985) { c = vec3f(0.6, 0.2, 0.2); }
  if (d.z < -0.985) { c = vec3f(0.2, 0.6, 0.2); }
  return c;
}

// What light of temperature t, shifted by g, has to be multiplied by: 1, or what takes back the
// change in brightness and leaves that in colour.
fn evened(t: f32, g: f32) -> f32 {
  if (P.effects.y > 0.5) {
    return 1.0;
  }
  let y = vec3f(0.2126, 0.7152, 0.0722);
  return dot(bb(t), y) / max(dot(bb(g * t), y), 1e-20);
}

// The sky in direction d, whose light arrives shifted by g; dx and dy are the ray differentials
// (see render/stars). The grid stays unshifted so it stays readable; it still shows aberration.
fn sky(d: vec3f, dx: vec3f, dy: vec3f, g: f32) -> vec3f {
  if (P.steps.w > 0.5) {
    return grid(d) * P.shift.w;
  }
  // A faint band, like the Milky Way, along a tilted great circle.
  let band = exp(-pow(dot(d, normalize(vec3f(0.3, 1.0, 0.4))) / 0.18, 2.0));
  let grain = hash3(floor(d * 300.0)).x;
  let milky = shift_rgb(vec3f(0.55, 0.5, 0.45), g) * band * (0.012 + 0.012 * grain);
  return (stars(d, dx, dy, P.proj.z, g, 520.0, 0.12, 3.0) + milky) * P.shift.w * evened(6500.0, g);
}

fn shade(c: vec3f) -> vec4f {
  let mapped = vec3f(1.0) - exp(-c * P.body.w);
  return vec4f(pow(mapped, vec3f(1.0 / 2.2)), 1.0);
}

// A static star's surface at x: light leaves it with energy p_t·u^t, u = ∂_t / √(1 − f).
fn star_light(x: vec3f, pt: f32, a: f32) -> vec3f {
  let fl = kerr_field(x, a);
  let e_em = pt / sqrt(max(1.0 - fl.f, 1e-4));
  let g = select(1.0, 1.0 / max(e_em, 1e-3), P.shift.x > 0.5);
  let lat = floor(atan2(x.z, length(x.xy)) / 0.3);
  let lon = floor(atan2(x.y, x.x) / 0.3);
  let shade_k = select(0.55, 1.0, ((i32(lat) + i32(lon)) & 1) == 0);
  return bb(g * P.body.z) * P.shift.z * shade_k * evened(P.body.z, g);
}

// Light of a disc whose gas scatters it, against the same flux sent out evenly, at an angle with
// cosine mu from the upright: straight up you see deeper, hotter gas. Eddington's law for a grey
// atmosphere, as in KERRBB (Li, Zimmerman, Narayan & McClintock 2005, astro-ph/0411583, eq. D20).
fn limb_darkening(mu: f32) -> f32 {
  return 0.5 + 0.75 * mu;
}

// 4-velocity (t, r, φ), Kerr–Schild, of gas that falls from the ISCO and keeps the energy and angular
// momentum it had there (plungeVelocity in src/bh/plunge.ts). Regular on the horizon.
fn plunging(r: f32, a: f32) -> vec3f {
  let E = P.plunge.y;
  let k = P.plunge.z - a * E;
  let s = r * r + a * a;
  let ur = -sqrt(2.0 / (3.0 * P.plunge.x)) * pow(max(P.plunge.x / r - 1.0, 0.0), 1.5);
  let share = (r * r + k * k) / (E * s - a * P.plunge.z - r * r * ur);
  return vec3f((a * k + s * share) / (r * r) - ur, ur, (k + a * share) / (r * r));
}

// Whether a ray at radius r that will not get out again can still meet the thin disc.
fn gas_below(r: f32) -> bool {
  return P.disc.z > 0.5 && r > P.disc.x;
}

// The disc where a ray crosses the equator at xc (BL radius rc), for a photon with covariant
// p_t, angular momentum L_z = (x × p)_z, |p_z| and p_r (Kerr–Schild). Down to the ISCO the emitter
// is on a prograde Kepler orbit, u = u^t (1, −Ω y, Ω x, 0), so p·u = u^t (p_t + Ω L_z). Below, it
// falls. w = 0: no light there (gap).
fn disc_light(xc: vec3f, rc: f32, pt: f32, lz: f32, pz: f32, pr: f32, a: f32) -> vec4f {
  // The light's energy for the camera (1) over that for the gas.
  var g = 1.0;
  if (rc < P.plunge.x) {
    let u = plunging(rc, a);
    g = 1.0 / max(pt * u.x + pr * u.y + lz * u.z, 1e-3);
  } else {
    let omega = 1.0 / (pow(rc, 1.5) + a);
    let v = vec4f(1.0, -omega * xc.y, omega * xc.x, 0.0);
    let vl = lower(v, kerr_field(vec3f(xc.xy, 0.0), a));
    let norm = -dot(vl, v);
    if (norm > 0.0) {
      g = sqrt(norm) / max(pt + omega * lz, 1e-3 * sqrt(norm));
    }
  }
  // On the equator ∂_z has length 1 and is upright for the gas too, which stays in that plane.
  let even = P.disc.z < 1.5;
  let share = select(limb_darkening(min(pz * g, 1.0)), 1.0, even);
  let t = disc_temperature(rc);
  let by = select(1.0, g, P.shift.x > 0.5);
  return vec4f(bb(by * t) * evened(t, by) * P.shift.y * share, select(0.0, 1.0, t > 1.0));
}

// Cubic Hermite interpolation of u over a step of length h, at offset s, from u and du/dφ.
fn hermite(a: vec2f, b: vec2f, h: f32, s: f32) -> f32 {
  let t = s / h;
  let t2 = t * t;
  let t3 = t2 * t;
  return (2.0 * t3 - 3.0 * t2 + 1.0) * a.x + (t3 - 2.0 * t2 + t) * h * a.y
    + (-2.0 * t3 + 3.0 * t2) * b.x + (t3 - t2) * h * b.y;
}

fn binet(s: vec2f) -> vec2f {
  return vec2f(s.y, s.x * (3.0 * s.x - 1.0));
}

// a = 0: spherical symmetry keeps every ray in the plane of the centre, the camera and its
// direction, and these coordinates are Schwarzschild's in space. So the orbit is the Binet
// equation u'' = −u + 3u² in u = 1/r against the angle φ swept from the camera: two numbers
// per step instead of a 3D state, steps of a fixed angle, and an exact asymptote at the end.
fn trace_schwarzschild(x0: vec3f, p: vec4f) -> Seen {
  let r0 = length(x0);
  let n0 = x0 / r0;
  let d0 = deriv0(x0, p).dx;
  let lvec = cross(x0, p.yzw);
  let L = length(lvec);
  let surface = P.body.y;
  let radial = dot(n0, d0);
  let tan = d0 - radial * n0;
  if (length(tan) < 1e-6 * length(d0)) {
    // Straight in or out.
    if (radial > 0.0) {
      return sky_at(n0);
    }
    if (surface > 0.0) {
      return lit(star_light(surface * n0, p.x, 0.0));
    }
    return lit(vec3f(0.0));
  }
  let t = normalize(tan);
  // u and du/dφ = −(dr/dλ)/L, as dφ/dλ = L/r².
  var s = vec2f(1.0 / r0, -radial / L);
  var phi = 0.0;
  // Past here, heading out, the rest of the bend is under a pixel and the disc is behind.
  var u_stop = min(1.0 / BINET_R, 0.25 / r0);
  if (P.disc.z > 0.5) {
    u_stop = min(u_stop, 1.0 / (1.02 * P.disc.y));
  }
  let u_surf = select(0.5 / 1.01, 1.0 / surface, surface > 0.0);
  // The equator crosses the orbit plane where cos φ n0.z + sin φ t.z = 0.
  let phi_eq = atan2(-n0.z, t.z);
  let max_steps = i32(P.steps.x);
  for (var i = 0; i < max_steps; i++) {
    if (s.x < u_stop && s.y < 0.0) {
      // Straight on from here: u = sin(φ∞ − φ)/b.
      let pf = phi + atan2(s.x, -s.y);
      return sky_at(cos(pf) * n0 + sin(pf) * t);
    }
    if (surface == 0.0 && s.x > 1.0 / 3.0 && s.y > 0.0 && !gas_below(1.0 / s.x)) {
      // Inside the photon sphere and heading in: never gets back out.
      return lit(vec3f(0.0));
    }
    let h = min(BINET_H, BINET_U * s.x / max(abs(s.y), 1e-6));
    let k1 = binet(s);
    let k2 = binet(s + 0.5 * h * k1);
    let k3 = binet(s + 0.5 * h * k2);
    let k4 = binet(s + h * k3);
    let sn = s + (h / 6.0) * (k1 + 2.0 * k2 + 2.0 * k3 + k4);
    // Where u reaches the surface (or the horizon) within this step, linearly; else past it.
    let hit = sn.x >= u_surf;
    let ph = phi + h * select(2.0, clamp((u_surf - s.x) / (sn.x - s.x), 0.0, 1.0), hit);
    if (P.disc.z > 0.5) {
      // The next equator crossing at or after φ (at most one per step, as h < π).
      let pc = phi_eq + ceil((phi - phi_eq) / PI_F) * PI_F;
      if (pc <= min(phi + h, ph)) {
        let uc = hermite(s, sn, h, pc - phi);
        let rc = 1.0 / uc;
        if (uc > 0.0 && rc >= P.disc.x && rc <= P.disc.y) {
          let xc = rc * (cos(pc) * n0 + sin(pc) * t);
          // dr/dλ = −L u′, and from it p_r in Kerr–Schild coordinates.
          let du = (hermite(s, sn, h, pc - phi + 0.01) - hermite(s, sn, h, pc - phi - 0.01)) / 0.02;
          let pr = (-L * du * rc - 2.0 * p.x) / max(rc - 2.0, 1e-3);
          let d = disc_light(xc, rc, p.x, lvec.z, length(lvec.xy) / rc, pr, 0.0);
          if (d.w > 0.5) {
            return lit(d.rgb);
          }
        }
      }
    }
    if (hit) {
      if (surface == 0.0) {
        return lit(vec3f(0.0));
      }
      return lit(star_light(surface * (cos(ph) * n0 + sin(ph) * t), p.x, 0.0));
    }
    s = sn;
    phi += h;
  }
  // Out of steps: winding on the photon sphere.
  return lit(vec3f(0.0));
}

// ---- Kerr through Carter's constant (CPU reference and derivation: src/bh/mino.ts) ----
// Besides E = −p_t and L = p_φ, Kerr null geodesics keep Carter's constant Q, and in Mino time
// the radial and polar motions decouple into 1D motions with polynomial forces: ρ = 1/r on a
// line, and the polar direction m as a particle on the unit sphere, which passes the poles
// smoothly (φ itself does not). A few multiply-adds per stage, and the constants hold exactly.
// Steps: at most MINO_HA in angle, and ρ changes by at most MINO_HR · max(ρ, MINO_RMIN).
const MINO_HA: f32 = 0.3;
const MINO_HR: f32 = 0.5;
const MINO_RMIN: f32 = 0.05;
// With jets: down to here, as they reach far out. A step is looked at in JET_LOOKS parts, and one that
// comes within JET_NEAR of the wall (as a share of its radius) is cut into JET_PIECES.
const MINO_RMIN_JETS: f32 = 0.015;
const JET_LOOKS: i32 = 3;
const JET_PIECES: i32 = 4;
const JET_NEAR: f32 = 0.6;
// Places per step at which the thick flow's light is taken.
const FLOW_PIECES: i32 = 3;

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

fn mino_deriv(c: MinoC, s: MinoS) -> MinoS {
  let a = c.a;
  let p = s.rho.x;
  let p2 = p * p;
  let P = c.E * (1.0 + a * a * p2) - a * c.L * p2;
  let D = 1.0 - 2.0 * p + a * a * p2;
  let u = s.m.z;
  let w = c.w0 + 2.0 * c.ae2 * u * u;
  var o: MinoS;
  o.rho = vec2f(s.rho.y,
    2.0 * p * (c.E * a * a - a * c.L) * P - c.K * p * (1.0 - 3.0 * p + 2.0 * a * a * p2));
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

// A step of the Mino tracer, as the cubics through its ends.
struct MinoStep {
  s: MinoS,
  d: MinoS,
  sn: MinoS,
  dn: MinoS,
  h: f32,
};

fn step_rho(j: ptr<function, MinoStep>, t: f32) -> f32 {
  return max(herm((*j).s.rho.x, (*j).s.rho.y, (*j).sn.rho.x, (*j).sn.rho.y, (*j).h, t), 1e-4);
}

fn step_m(j: ptr<function, MinoStep>, t: f32) -> vec3f {
  let t2 = t * t;
  let t3 = t2 * t;
  return (2.0 * t3 - 3.0 * t2 + 1.0) * (*j).s.m + (t3 - 2.0 * t2 + t) * (*j).h * (*j).s.v
    + (3.0 * t2 - 2.0 * t3) * (*j).sn.m + (t3 - t2) * (*j).h * (*j).sn.v;
}

fn step_offset(j: ptr<function, MinoStep>, t: f32) -> f32 {
  let m = step_m(j, t);
  return wall_offset(step_rho(j, t), m.z, dot(m.xy, m.xy));
}

// What a point of a step has for the jets and the flow.
fn step_point(j: ptr<function, MinoStep>, t: f32) -> JetPoint {
  let m = step_m(j, t);
  let h = (*j).h;
  var q: JetPoint;
  q.rho = step_rho(j, t);
  q.c = m.z;
  q.s2 = dot(m.xy, m.xy);
  q.kr = -herm((*j).s.rho.y, (*j).d.rho.y, (*j).sn.rho.y, (*j).dn.rho.y, h, t) / (q.rho * q.rho);
  q.vz = herm((*j).s.v.z, (*j).d.v.z, (*j).sn.v.z, (*j).dn.v.z, h, t);
  return q;
}

// The thick flow's light on the part [0, end] of a step.
fn mino_flow(c: MinoC, j: ptr<function, MinoStep>, end: f32) {
  let piece = end / f32(FLOW_PIECES);
  for (var i = 0; i < FLOW_PIECES; i++) {
    flow_piece(step_point(j, (f32(i) + 0.5) * piece), piece * (*j).h, -c.E, c.L);
  }
}

// The light of jets and flow on the part [0, end] of a step. For the jets, a look at a few places tells whether the wall is
// near; only there does the ray get cut into finer pieces.
fn mino_glow(c: MinoC, s: MinoS, d: MinoS, sn: MinoS, dn: MinoS, h: f32, end: f32) {
  var j = MinoStep(s, d, sn, dn, h);
  if (FLOW) {
    mino_flow(c, &j, end);
  }
  if (!JETS) {
    return;
  }
  let part = end / f32(JET_LOOKS);
  let piece = part / f32(JET_PIECES);
  var y0 = step_offset(&j, 0.0);
  for (var i = 0; i < JET_LOOKS; i++) {
    let start = part * f32(i);
    let y1 = step_offset(&j, start + part);
    if (min(y0, y1) < JET_NEAR && max(y0, y1) > -JET_NEAR) {
      var a = y0;
      for (var n = 0; n < JET_PIECES; n++) {
        let t0 = start + piece * f32(n);
        var b = y1;
        if (n + 1 < JET_PIECES) {
          b = step_offset(&j, t0 + piece);
        }
        let on = sheath(a, b);
        if (on.x > 0.0) {
          let q = step_point(&j, t0 + on.y * piece);
          glow += on.x * piece * h * jet_light(q, -c.E, c.L);
        }
        a = b;
      }
    }
    y0 = y1;
  }
}

// Φ(r) = ∫_∞^r a/Δ dr: φ_KS = φ_BL + Φ(r).
fn phi_shift(a: f32, r: f32) -> f32 {
  let d = sqrt(max(1.0 - a * a, 0.0));
  if (d < 1e-3) {
    return -a / (r - 1.0);
  }
  return a / (2.0 * d) * log((r - 1.0 - d) / (r - 1.0 + d));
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
    let h = min(MINO_HA / max(omega, abs(d1.psi)),
      MINO_HR * max(s.rho.x, select(MINO_RMIN, MINO_RMIN_JETS, GLOWING)) / max(abs(s.rho.y), 1e-12));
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
    sn.rho.y = sign(sn.rho.y) * sqrt(max(radial_pot(c, sn.rho.x), 0.0));
    let dn = mino_deriv(c, sn);
    var hit = 2.0;
    if (sn.rho.x <= 0.0) {
      hit = herm_root(s.rho.x, s.rho.y, sn.rho.x, sn.rho.y, h);
    }
    if (on_disc && s.m.z * sn.m.z <= 0.0 && s.m.z != sn.m.z) {
      let t = herm_root(s.m.z, s.v.z, sn.m.z, sn.v.z, h);
      if (t <= hit) {
        let rc = 1.0 / herm(s.rho.x, s.rho.y, sn.rho.x, sn.rho.y, h, t);
        if (rc >= P.disc.x && rc <= P.disc.y) {
          // The disc's light depends on r and the constants only (it is axisymmetric). On the
          // equator Q = p_θ², and p_θ = −r p_z.
          let xc = vec3f(sqrt(rc * rc + a * a), 0.0, 0.0);
          let pz = sqrt(max(c.w0 - c.L * c.L, 0.0)) / rc;
          // Δ p_r is −ρ′ / ρ² in Boyer–Lindquist coordinates.
          let pr = (-herm(s.rho.y, d1.rho.y, sn.rho.y, dn.rho.y, h, t) * rc * rc - 2.0 * rc * p.x - a * c.L)
            / max(rc * rc - 2.0 * rc + a * a, 1e-3);
          let dl = disc_light(xc, rc, p.x, c.L, pz, pr, a);
          if (dl.w > 0.5) {
            if (GLOWING) {
              mino_glow(c, s, d1, sn, dn, h, t);
            }
            return lit(dl.rgb);
          }
        }
      }
    }
    if (GLOWING) {
      mino_glow(c, s, d1, sn, dn, h, min(hit, 1.0));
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

// The covariant momentum of light that passes x along the coordinate direction d with −p_t = pt, and
// (last) the affine length per length along d. That is 0 where no light can come straight out: in the
// ergosphere, which such light would leave with no energy at all.
struct Passing {
  p: vec4f,
  per_length: f32,
};
fn passing(x: vec3f, d: vec3f, pt: f32, a: f32) -> Passing {
  let fl = kerr_field(x, a);
  let q = dot(fl.l, d);
  let s = 1.0 - fl.f;
  if (s <= 0.0 && q < 0.0) {
    return Passing(vec4f(pt, 0.0, 0.0, 0.0), 0.0);
  }
  let kt = (fl.f * q - sqrt(fl.f * fl.f * q * q + s * (dot(d, d) + fl.f * q * q))) / s;
  let at = lower(vec4f(kt, d), fl);
  return Passing(at * (pt / at.x), at.x / pt);
}

// The light of jets and flow along a straight line from x, up to the length `end`.
fn straight_glow(x: vec3f, d: vec3f, pt: f32, end: f32, a: f32) {
  var t = 0.0;
  var here = passing(x, d, pt, a);
  var q0 = jet_point(x, here.p, a);
  for (var i = 0; i < 200 && t < end; i++) {
    let step = min(0.06 / q0.rho, end - t);
    let x1 = x + (t + step) * d;
    let next = passing(x1, d, pt, a);
    let q1 = jet_point(x1, next.p, a);
    let r = 1.0 / q1.rho;
    let sigma = r * r + a * a * q1.c * q1.c;
    glow_piece(q0, q1, step * next.per_length / sigma, pt, x1.x * next.p.z - x1.y * next.p.y);
    if (r > 500.0 && dot(x1, d) > 0.0) {
      return;
    }
    t += step;
    q0 = q1;
  }
}

// Light that gravity does not bend: straight lines in these coordinates, from the camera in the
// direction d. What light goes through in energy stays as it is, so colours still shift.
fn trace_straight(x: vec3f, d: vec3f, pt: f32) -> Seen {
  let a = P.pos.w;
  let surface = P.body.y;
  let size = select(P.body.x, surface, surface > 0.0);
  // The horizon is an ellipsoid here, a sphere without spin. From inside there is nothing to hit.
  let axes = vec3f(vec2f(sqrt(size * size + a * a)), size);
  let o = x / axes;
  let w = d / axes;
  let along = dot(o, w);
  let c = dot(o, o) - 1.0;
  let root = along * along - dot(w, w) * c;
  var end = 1e9;
  if (c > 0.0 && along < 0.0 && root > 0.0) {
    end = c / (sqrt(root) - along);
  }
  let to_disc = -x.z / select(d.z, 1e-9, d.z == 0.0);
  if (P.disc.z > 0.5 && to_disc > 0.0 && to_disc < end) {
    let xc = vec3f((x + to_disc * d).xy, 0.0);
    let rc = bl_radius(xc, a);
    if (rc >= P.disc.x && rc <= P.disc.y) {
      // The light that passes here in this direction with the energy it has at the camera.
      let light = passing(xc, d, pt, a);
      if (light.per_length == 0.0) {
        return lit(vec3f(0.0));
      }
      let p = light.p;
      let seen = disc_light(xc, rc, pt, xc.x * p.z - xc.y * p.y, abs(p.w), dot(kerr_field(xc, a).l, p.yzw), a);
      if (seen.w > 0.5) {
        if (GLOWING) {
          straight_glow(x, d, pt, to_disc, a);
        }
        return lit(seen.rgb);
      }
    }
  }
  if (GLOWING) {
    straight_glow(x, d, pt, end, a);
  }
  if (end < 1e9) {
    if (surface > 0.0) {
      return lit(star_light(x + end * d, pt, a));
    }
    return lit(vec3f(0.0));
  }
  return sky_at(normalize(d));
}

// The light of jets and flow on a short step of the general tracer, h long in the affine parameter.
fn general_glow(x: vec3f, p: vec4f, xn: vec3f, pn: vec4f, h: f32, a: f32) {
  let q0 = jet_point(x, p, a);
  let q1 = jet_point(xn, pn, a);
  let r = 0.5 / q0.rho + 0.5 / q1.rho;
  glow_piece(q0, q1, h / (r * r + a * a * q0.c * q1.c), p.x, x.x * p.z - x.y * p.y);
}

fn trace(x0: vec3f, p0: vec4f) -> Seen {
  let a = P.pos.w;
  var x = x0;
  var p = p0;
  // Light from the sky at infinity has positive energy there, −p_t > 0 for the photon, which is
  // p_t > 0 for this backwards k. Rays with p_t ≤ 0 exist only inside the horizon (or the
  // ergosphere): traced back they come from the far side of the eternal hole (the white hole
  // and the other universe), which these coordinates do not reach. Draw them black.
  if (P.body.y == 0.0 && p.x <= 0.0) {
    return lit(vec3f(0.0));
  }
  if (P.effects.x < 0.5) {
    return trace_straight(x, deriv(x, p, a).dx, p.x);
  }
  // The Binet tracer assumes a camera outside the horizon; inside, use the general one.
  if (SCHWARZSCHILD && (P.body.y > 0.0 || dot(x, x) > 2.05 * 2.05)) {
    return trace_schwarzschild(x, p);
  }
  let rh = P.body.x;
  let surface = P.body.y;
  if (!SCHWARZSCHILD && surface == 0.0 && bl_radius(x, a) > 1.05 * rh) {
    return trace_mino(x, p, a);
  }
  // A camera inside the horizon (or just above it): decide from the constants of motion which
  // rays get out, not from the integration. A ray with little energy −p_t turns back right at
  // the horizon, where these coordinates blow up for it (it runs along the past horizon), and
  // one long step there used to throw it out to the sky: a ring of false stars in the shadow.
  var wall = 1e9;
  if (surface == 0.0) {
    // The backwards ray k = −(photon): E and L are the photon's with p → −p.
    let start = mino_start(x, -p, a);
    let r0 = bl_radius(x, a);
    // Out through the future horizon only: E (r₊² + a²) − aL > 0 there.
    if (r0 < rh && start.c.E * (rh * rh + a * a) - a * start.c.L <= 0.0) {
      return lit(vec3f(0.0));
    }
    let turn = turning_radius(start.c, start.Q, r0);
    if (turn > 0.0) {
      if (!GLOWING && (P.disc.z < 0.5 || turn < P.disc.x)) {
        return lit(vec3f(0.0));
      }
      // It can still end on the disc's inner part or pass through glowing gas, but no further out than this.
      wall = turn * 1.001;
    }
  }
  let max_steps = i32(P.steps.x);
  let esc = P.steps.z;
  // Prograde equatorial photon orbit: no ray moving inwards inside it gets back out.
  let r_ph = 2.0 * (1.0 + cos(2.0 / 3.0 * acos(-a)));
  for (var i = 0; i < max_steps; i++) {
    let d1 = deriv(x, p, a);
    let r = d1.r;
    if (surface > 0.0 && r < surface) {
      return lit(star_light(x, p.x, a));
    }
    // dr/dλ, exact also off the equator of a spinning hole.
    let outward = dot(d1.gr, d1.dx);
    // Falling into the horizon (traced backwards): captured. From a camera inside the horizon
    // every ray traced back moves outwards, since r only decreases to the future there, and
    // crosses the horizon out to the light that fell in after you.
    if (r < rh * 1.01 && outward <= 0.0) {
      return lit(vec3f(0.0));
    }
    if (!GLOWING && surface == 0.0 && r < r_ph && outward < 0.0 && !gas_below(r)) {
      return lit(vec3f(0.0));
    }
    if (r > wall) {
      return lit(vec3f(0.0));
    }
    if (r > esc && outward > 0.0) {
      return sky_at(normalize(d1.dx));
    }
    // Step grows with r and shrinks near the horizon where rays wind. It is a coordinate length:
    // traced backwards, rays falling in move ever faster in these coordinates near r₊. Glowing gas
    // is added up once per step, so steps through it are shorter.
    let h = select(1.0, select(0.5, 0.3, JETS), GLOWING && r > rh) * P.steps.y * r * clamp((r - rh) * NEAR_K, NEAR_LO, 1.0) * min(pow(max(r * 0.1, 1.0), GROW), GROW_CAP) / max(length(d1.dx), 1.0);
    let d2 = deriv(x + 0.5 * h * d1.dx, p + vec4f(0.0, 0.5 * h * d1.dp), a);
    let d3 = deriv(x + 0.5 * h * d2.dx, p + vec4f(0.0, 0.5 * h * d2.dp), a);
    let d4 = deriv(x + h * d3.dx, p + vec4f(0.0, h * d3.dp), a);
    let xn = x + (h / 6.0) * (d1.dx + 2.0 * d2.dx + 2.0 * d3.dx + d4.dx);
    let pn = p + vec4f(0.0, (h / 6.0) * (d1.dp + 2.0 * d2.dp + 2.0 * d3.dp + d4.dp));
    if (P.disc.z > 0.5 && x.z * xn.z <= 0.0 && x.z != xn.z) {
      // Crossed the equatorial plane: interpolate to it and test the disc's radii.
      let s = x.z / (x.z - xn.z);
      let xc = mix(x, xn, s);
      let rc = bl_radius(vec3f(xc.xy, 0.0), a);
      if (rc >= P.disc.x && rc <= min(P.disc.y, wall)) {
        let pc = mix(p, pn, s);
        let d = disc_light(xc, rc, pc.x, xc.x * pc.z - xc.y * pc.y, abs(pc.w), dot(kerr_field(xc, a).l, pc.yzw), a);
        if (d.w > 0.5) {
          if (GLOWING) {
            general_glow(x, p, xc, pc, s * h, a);
          }
          return lit(d.rgb);
        }
      }
    }
    if (GLOWING) {
      general_glow(x, p, xn, pn, h, a);
    }
    if (any(xn != xn) || any(pn != pn)) {
      return lit(vec3f(0.0));
    }
    x = xn;
    p = pn;
  }
  // Out of steps. Traced backwards in ingoing Kerr–Schild coordinates, a ray falling in only
  // approaches the horizon (it would cross the past horizon, which these coordinates do not
  // reach), and rays near the photon orbit wind many times: both end here. Close in, call it
  // captured; further out, take the direction the ray had.
  if (wall < 1e9 || bl_radius(x, a) < 2.0 * rh) {
    return lit(vec3f(0.0));
  }
  return sky_at(normalize(deriv(x, p, a).dx));
}

@fragment
fn fs(in: VsOut) -> @location(0) vec4f {
  let a = P.pos.w;
  let dir = normalize(vec3f(in.ndc.x / P.proj.x, in.ndc.y / P.proj.y, -1.0));
  // Backwards in time along the view direction: k = −e0 + n^i e_i, so the photon reaching the
  // camera has energy −p·u = 1 for the camera.
  let k = -P.e0 + dir.x * P.e1 + dir.y * P.e2 + dir.z * P.e3;
  let x = P.pos.xyz;
  let p = lower(k, kerr_field(x, a));
  let seen = trace(x, p);
  let glowing = glow * P.jet.rgb + haze * P.flow.x;
  // Ray differentials from the neighbouring pixels of the 2 × 2 block, which the GPU shades
  // together anyway. They mean nothing across an edge (one pixel on the sky, the other on the
  // disc or in the shadow): there, a round footprint, as large as the good side says or else
  // as without lensing. Derivatives must be taken here, where every pixel passes.
  let on_sky = select(0.0, 1.0, any(seen.d != vec3f(0.0)));
  var dx = dpdxFine(seen.d);
  var dy = dpdyFine(seen.d);
  let edge_x = dpdxFine(on_sky) != 0.0;
  let edge_y = dpdyFine(on_sky) != 0.0;
  if (on_sky == 0.0) {
    return shade(seen.c + glowing);
  }
  if (edge_x && edge_y) {
    // The boost alone: the light's energy for the camera (1) over that for the unboosted ship.
    // A pixel covers D times the sky angle the ship would see there (dΩ_ship = D² dΩ_camera).
    let boost_d = 1.0 / max(dot(p, P.ship_u), 1e-3);
    let side = select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), abs(seen.d.z) < 0.7);
    dx = normalize(cross(seen.d, side)) * P.proj.z * boost_d;
    dy = cross(seen.d, dx);
  } else if (edge_x) {
    dx = cross(seen.d, dy);
  } else if (edge_y) {
    dy = cross(seen.d, dx);
  }
  // Sky light comes from observers at rest far away, u = ∂_t, so its shift is 1/p_t: the
  // camera's own motion (Doppler, beaming) and depth in the potential (gravitational blueshift).
  let g_sky = select(1.0, 1.0 / max(p.x, 1e-3), P.shift.x > 0.5);
  return shade(sky(seen.d, dx, dy, g_sky) + glowing);
}
