// Per-pixel null geodesics in Kerr–Schild coordinates (M = 1), traced backwards from the
// camera: the same Hamiltonian and hand-derived forces as src/bh/kerr.ts, in f32, with RK4 and
// a step that grows with r. A ray ends at the horizon (or a star's surface), on the thin disc
// in the equatorial plane, or far out, where it picks up the sky.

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
  disc: vec4f,   // r_in, r_out, on (1/0), T(r) table count
  body: vec4f,   // horizon r+, surface radius (0: black hole), surface T (K), exposure
  steps: vec4f,  // max steps, step scale, escape radius, sky (0 stars, 1 grid)
  shift: vec4f,  // redshift on (1/0), disc brightness, star brightness, sky brightness
  ship_u: vec4f, // the ship's own (unboosted) 4-velocity: equals e0 when there is no boost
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
// Linear sRGB of black-body light, 256 entries evenly in log T from 500 K to 100 000 K.
@group(0) @binding(1) var<storage, read> blackbody: array<vec4f>;
// Disc temperature (K) at radii evenly spaced from r_in to r_out.
@group(0) @binding(2) var<storage, read> disc_t: array<f32>;

#include "render/light"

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
  let u = clamp((r - P.disc.x) / (P.disc.y - P.disc.x), 0.0, 1.0) * f32(n - 1u);
  let i = u32(floor(u));
  let j = min(i + 1u, n - 1u);
  return mix(disc_t[i], disc_t[j], u - f32(i));
}

fn hash3(p: vec3f) -> vec3f {
  var q = fract(p * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yxx) * q.zyx);
}

// Stars on a cube-map grid: each cell may hold one star, jittered, with a power-law brightness
// and a black-body colour; drawn as a Gaussian about a pixel wide. Their light is shifted by
// `shift` (1 for an observer at rest far away). `wide` is how many times the sky angle at rest
// one pixel covers compared to without a boost (the boost's Doppler factor D).
fn stars(d: vec3f, shift: f32, wide: f32) -> vec3f {
  let ad = abs(d);
  var face: f32;
  var uv: vec2f;
  if (ad.x >= ad.y && ad.x >= ad.z) {
    face = select(1.0, 0.0, d.x > 0.0);
    uv = d.yz / ad.x;
  } else if (ad.y >= ad.z) {
    face = select(3.0, 2.0, d.y > 0.0);
    uv = d.xz / ad.y;
  } else {
    face = select(5.0, 4.0, d.z > 0.0);
    uv = d.xy / ad.z;
  }
  let n = 520.0;
  let g = (uv * 0.5 + 0.5) * n;
  let cell = floor(g);
  var col = vec3f(0.0);
  let px = max(P.proj.z * wide * n * 0.45, 0.3); // pixel size in cells
  for (var dy = -1; dy <= 1; dy++) {
    for (var dx = -1; dx <= 1; dx++) {
      let c = cell + vec2f(f32(dx), f32(dy));
      let h = hash3(vec3f(c, face * 17.0 + 3.0));
      if (h.z > 0.12) {
        continue;
      }
      let centre = c + 0.2 + 0.6 * h.xy;
      let dist = length(g - centre);
      let m = pow(h.z / 0.12, 6.0) * 3.0;
      let w = exp(-0.5 * dist * dist / (px * px)) / (px * px);
      let temp = 2800.0 + 12000.0 * fract(h.x * 7.13 + h.y * 3.7);
      let tint = bb(temp * shift) / max(bb(temp).g, 1e-6);
      col += tint * (0.04 * m * w);
    }
  }
  // A faint band, like the Milky Way, along a tilted great circle.
  let band = exp(-pow(dot(d, normalize(vec3f(0.3, 1.0, 0.4))) / 0.18, 2.0));
  let grain = hash3(floor(d * 300.0)).x;
  col += shift_rgb(vec3f(0.55, 0.5, 0.45), shift) * band * (0.012 + 0.012 * grain);
  return col;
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

// The grid stays unshifted so it stays readable; it still shows aberration.
fn sky(d: vec3f, g: f32, wide: f32) -> vec3f {
  if (P.steps.w > 0.5) {
    return grid(d) * P.shift.w;
  }
  return stars(d, g, wide) * P.shift.w;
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
  return bb(g * P.body.z) * P.shift.z * shade_k;
}

// The disc where a ray crosses the equator at xc (BL radius rc), for a photon with covariant
// p_t and angular momentum L_z = (x × p)_z. The emitter is on a prograde Kepler orbit,
// u = u^t (1, −Ω y, Ω x, 0), so p·u = u^t (p_t + Ω L_z). w = 0: no light there (gap).
fn disc_light(xc: vec3f, rc: f32, pt: f32, lz: f32, a: f32) -> vec4f {
  let omega = 1.0 / (pow(rc, 1.5) + a);
  let v = vec4f(1.0, -omega * xc.y, omega * xc.x, 0.0);
  let vl = lower(v, kerr_field(vec3f(xc.xy, 0.0), a));
  let norm = -dot(vl, v);
  var g = 1.0;
  if (P.shift.x > 0.5 && norm > 0.0) {
    g = sqrt(norm) / max(pt + omega * lz, 1e-3 * sqrt(norm));
  }
  let t = disc_temperature(rc);
  return vec4f(bb(g * t) * P.shift.y, select(0.0, 1.0, t > 1.0));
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
fn trace_schwarzschild(x0: vec3f, p: vec4f, g_sky: f32, boost_d: f32) -> vec3f {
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
      return sky(n0, g_sky, boost_d);
    }
    if (surface > 0.0) {
      return star_light(surface * n0, p.x, 0.0);
    }
    return vec3f(0.0);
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
      return sky(cos(pf) * n0 + sin(pf) * t, g_sky, boost_d);
    }
    if (surface == 0.0 && s.x > 1.0 / 3.0 && s.y > 0.0) {
      // Inside the photon sphere and heading in: never gets back out.
      return vec3f(0.0);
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
          let d = disc_light(xc, rc, p.x, lvec.z, 0.0);
          if (d.w > 0.5) {
            return d.rgb;
          }
        }
      }
    }
    if (hit) {
      if (surface == 0.0) {
        return vec3f(0.0);
      }
      return star_light(surface * (cos(ph) * n0 + sin(ph) * t), p.x, 0.0);
    }
    s = sn;
    phi += h;
  }
  // Out of steps: winding on the photon sphere.
  return vec3f(0.0);
}

@fragment
fn fs(in: VsOut) -> @location(0) vec4f {
  let a = P.pos.w;
  let dir = normalize(vec3f(in.ndc.x / P.proj.x, in.ndc.y / P.proj.y, -1.0));
  // Backwards in time along the view direction: k = −e0 + n^i e_i, so the photon reaching the
  // camera has energy −p·u = 1 for the camera.
  let k = -P.e0 + dir.x * P.e1 + dir.y * P.e2 + dir.z * P.e3;
  var x = P.pos.xyz;
  var p = lower(k, kerr_field(x, a));
  // Sky light comes from observers at rest far away, u = ∂_t, so its shift is 1/p_t: the
  // camera's own motion (Doppler, beaming) and depth in the potential (gravitational blueshift).
  let g_sky = select(1.0, 1.0 / max(p.x, 1e-3), P.shift.x > 0.5);
  // The boost alone: the light's energy for the camera (1) over that for the unboosted ship.
  // A pixel covers D times the sky angle the ship would see there (dΩ_ship = D² dΩ_camera).
  let boost_d = 1.0 / max(dot(p, P.ship_u), 1e-3);
  // Light from the sky at infinity has positive energy there, −p_t > 0 for the photon, which is
  // p_t > 0 for this backwards k. Rays with p_t ≤ 0 exist only inside the horizon (or the
  // ergosphere): traced back they come from the far side of the eternal hole (the white hole
  // and the other universe), which these coordinates do not reach. Draw them black.
  if (P.body.y == 0.0 && p.x <= 0.0) {
    return shade(vec3f(0.0));
  }
  // The Binet tracer assumes a camera outside the horizon; inside, use the general one.
  if (SCHWARZSCHILD && (P.body.y > 0.0 || dot(x, x) > 2.05 * 2.05)) {
    return shade(trace_schwarzschild(x, p, g_sky, boost_d));
  }
  }
  let rh = P.body.x;
  let surface = P.body.y;
  let max_steps = i32(P.steps.x);
  let esc = P.steps.z;
  // Prograde equatorial photon orbit: no ray moving inwards inside it gets back out.
  let r_ph = 2.0 * (1.0 + cos(2.0 / 3.0 * acos(-a)));
  for (var i = 0; i < max_steps; i++) {
    let d1 = deriv(x, p, a);
    let r = d1.r;
    if (surface > 0.0 && r < surface) {
      return shade(star_light(x, p.x, a));
    }
    // dr/dλ, exact also off the equator of a spinning hole.
    let outward = dot(d1.gr, d1.dx);
    // Falling into the horizon (traced backwards): captured. From a camera inside the horizon
    // every ray traced back moves outwards, since r only decreases to the future there, and
    // crosses the horizon out to the light that fell in after you.
    if (r < rh * 1.01 && outward <= 0.0) {
      return shade(vec3f(0.0));
    }
    if (surface == 0.0 && r < r_ph && outward < 0.0) {
      return shade(vec3f(0.0));
    }
    if (r > esc && outward > 0.0) {
      return shade(sky(normalize(d1.dx), g_sky, boost_d));
    }
    // Step grows with r and shrinks near the horizon where rays wind. It is a coordinate length:
    // traced backwards, rays falling in move ever faster in these coordinates near r₊.
    let h = P.steps.y * r * clamp((r - rh) * NEAR_K, NEAR_LO, 1.0) * min(pow(max(r * 0.1, 1.0), GROW), GROW_CAP) / max(length(d1.dx), 1.0);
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
      if (rc >= P.disc.x && rc <= P.disc.y) {
        let pc = mix(p, pn, s);
        let d = disc_light(xc, rc, pc.x, xc.x * pc.z - xc.y * pc.y, a);
        if (d.w > 0.5) {
          return shade(d.rgb);
        }
      }
    }
    if (any(xn != xn) || any(pn != pn)) {
      return shade(vec3f(0.0));
    }
    x = xn;
    p = pn;
  }
  // Out of steps. Traced backwards in ingoing Kerr–Schild coordinates, a ray falling in only
  // approaches the horizon (it would cross the past horizon, which these coordinates do not
  // reach), and rays near the photon orbit wind many times: both end here. Close in, call it
  // captured; further out, take the direction the ray had.
  if (bl_radius(x, a) < 2.0 * rh) {
    return shade(vec3f(0.0));
  }
  return shade(sky(normalize(deriv(x, p, a).dx), g_sky, boost_d));
}
