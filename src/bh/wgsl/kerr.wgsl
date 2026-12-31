// Per-pixel null geodesics in Kerr–Schild coordinates (M = 1), traced backwards from the
// camera: the same Hamiltonian and hand-derived forces as src/bh/kerr.ts, in f32, with RK4 and
// a step that grows with r. A ray ends at the horizon (or a star's surface), on the thin disc
// in the equatorial plane, or far out, where it picks up the sky.
// Two fast paths use the symmetries instead: a = 0 the Binet equation in the orbit plane
// (trace_schwarzschild), and a hole seen from outside the horizon Carter's constant and Mino
// time (trace_mino). The general 3D tracer is left for cameras inside the horizon.
// This file holds the shader's inputs, the general tracer and the start; the rest is in the includes.

struct Params {
  pos: vec4f,    // camera x, y, z; spin a
  // Camera tetrad, contravariant (t, x, y, z): e0 = 4-velocity. It may be boosted against the
  // ship's own frame (src/math/boost.ts): aberration then comes from the ray directions and
  // the Doppler shift from the energies measured against e0.
  e0: vec4f,
  e1: vec4f,     // right
  e2: vec4f,     // up
  e3: vec4f,     // back
  proj: vec4f,   // fx, fy, pixel angle (rad), clock of the knots
  disc: vec4f,   // r_in, r_out, disc (0 none, 1 even, 2 limb-darkened), rows of its table
  body: vec4f,   // horizon r+, surface radius (0: black hole), surface T (K), exposure
  steps: vec4f,  // max steps, step scale, escape radius, sky (0 invented stars, 1 grid, 2 real stars)
  shift: vec4f,  // redshift on (1/0), disc brightness, star brightness, sky brightness
  ship_u: vec4f, // the ship's own (unboosted) 4-velocity: equals e0 when there is no boost
  effects: vec4f, // 1 with, 0 without: the bending of light, the change in brightness with g
  jet: vec4f,    // colour times brightness of the jets' light; rows in the table `jet_wall`
  jet_law: vec4f,  // half thickness of the sheath, −(slope of the spectrum), the electrons' η
  jet_grid: vec4f, // table: ln r of the first row, rows per ln r; 1/r down to which steps get longer, and to
  // which the thick flow shines
  plunge: vec4f, // the ISCO's radius, energy and angular momentum: the gas inside it keeps those
  flow: vec4f,   // the thick flow: brightness (0: none); then as jet_grid; rows in use of the table
  // Knots in the jets: what they add, as a multiple of the brightness (0: none), time between two,
  // half their length in time, half their width round the jet (rad).
  knots: vec4f,
  // Streaks in the thin disc: their clock, how strongly they change ln T, how many clumps fit round
  // the disc, and by how much ln T is lowered so that the disc gives off the same heat.
  streaks: vec4f,
};

@group(0) @binding(0) var<uniform> P: Params;

// Step length h = stepScale · r · near · far / |dx/dλ|, with values found by hill climbing
// (bench/hill.mjs) against tiny steps traced out to r = 3000 M, then given margin:
//   near = clamp(NEAR_K (r − r₊), NEAR_LO, 1) shortens steps close to the horizon;
//   far = min((r / 10)^GROW, GROW_CAP) lengthens them where the field is weak, ~ M / r.
// The fast paths have steps of their own (below, and in mino.wgsl), which `finer` scales with stepScale.
const STEP_SCALE: f32 = 0.14; // the knob's default
fn finer() -> f32 {
  return P.steps.y / STEP_SCALE;
}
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
// Set per pipeline: with knots in them (src/bh/knots.ts).
override KNOTS: bool = false;
// Set per pipeline: with the thick, hot flow round a hole (src/bh/flow.ts).
override FLOW: bool = false;
// Set per pipeline: with streaks in the thin disc (src/bh/streaks.ts).
override STREAKS: bool = false;
// Something that moves, so that the light's travel time counts.
override TIMED: bool = KNOTS || STREAKS;
// Something transparent that glows, so that a ray has to be followed to its very end.
override GLOWING: bool = JETS || FLOW;
// Linear sRGB of black-body light, 256 entries evenly in log T from 500 K to 100 000 K.
@group(0) @binding(1) var<storage, read> blackbody: array<vec4f>;
// The thin disc at radii evenly spaced in ln r from r_in to r_out: temperature (K), and which place of the
// streaks' pattern the gas carries: how much earlier, at how much less angle, and at which ln r.
@group(0) @binding(2) var<storage, read> disc_table: array<vec4f>;
// The plasma on the jets' wall, evenly in ln r (jetTable in src/bh/jet.ts).
struct JetRow {
  u: vec4f, // velocity (t, r, θ, φ), Boyer–Lindquist, with the t and φ parts times Δ
  b: vec4f, // unit vector along the magnetic field in the plasma's frame, likewise
  // Light per length, seen across the field. For the knots (src/bh/knots.ts): time and angle that the
  // plasma has taken to here, and how far knots are lit.
  light: vec4f,
};
@group(0) @binding(3) var<storage, read> jet_wall: array<JetRow>;
// The thick flow, evenly in ln r (flowTable in src/bh/flow.ts).
struct FlowRow {
  // u^r and dφ/dt (Boyer–Lindquist), ln of its light's critical frequency (Hz), width over cos θ.
  gas: vec4f,
  light: vec4f, // light per length in the equator's plane, and absorption (flowAbsorption)
};
@group(0) @binding(4) var<storage, read> flow_gas: array<FlowRow>;
// Synchrotron light from hot electrons, evenly in ln of its critical frequency.
struct Hue {
  light: vec4f,    // linear sRGB
  absorbed: vec4f, // how strongly it absorbs red, green and blue: I(x) / x
};
@group(0) @binding(5) var<storage, read> synchrotron: array<Hue>;
// The knots, repeating: how early or late (in times between two) and the angle, upper and lower jet.
@group(0) @binding(6) var<storage, read> knot_list: array<vec4f>;
// The stars of the Hipparcos catalogue (starTable in src/render/real-stars.ts).
@group(0) @binding(7) var<storage, read> star_table: array<vec4f>;
const HUE_LO: f32 = 23.0258509; // ln 10¹⁰
const HUE_HI: f32 = 43.7491168; // ln 10¹⁹

#include "render/light"
#include "render/stars"
#include "render/real-stars"
#include "bh/space"
#include "bh/ends"
#include "bh/streaks"
#include "bh/disc"
#include "bh/time"
#include "bh/jets"
#include "bh/knots"
#include "bh/flow"
#include "bh/schwarzschild"
#include "bh/mino"
#include "bh/mino-glow"
#include "bh/straight"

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

// The light of jets and flow on a short step of the general tracer, h long in the affine parameter and
// dt in time.
fn general_glow(x: vec3f, p: vec4f, xn: vec3f, pn: vec4f, h: f32, dt: f32, a: f32) {
  var q0 = jet_point(x, p, a);
  var q1 = jet_point(xn, pn, a);
  if (KNOTS) {
    q0.t = ray_time - ks_ahead(1.0 / q0.rho, a);
    q1.t = ray_time + dt - ks_ahead(1.0 / q1.rho, a);
  }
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
  // and the other universe), which these coordinates do not reach. There they are black, but gas on the
  // way can send out such light.
  let bound = P.body.y == 0.0 && p.x <= 0.0;
  if (bound && !GLOWING && P.disc.z < 0.5) {
    return lit(vec3f(0.0));
  }
  if (P.effects.x < 0.5) {
    if (bound) {
      return lit(vec3f(0.0));
    }
    return trace_straight(x, deriv(x, p, a).dx, p.x);
  }
  // The Binet tracer assumes a camera outside the horizon; inside, use the general one.
  if (!bound && SCHWARZSCHILD && (P.body.y > 0.0 || dot(x, x) > 2.05 * 2.05)) {
    return trace_schwarzschild(x, p);
  }
  let rh = P.body.x;
  let surface = P.body.y;
  // Light of next to no energy goes by the general tracer: the times in mino.wgsl divide by it.
  if (!SCHWARZSCHILD && surface == 0.0 && p.x > 1e-3 && bl_radius(x, a) > 1.05 * rh) {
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
      if (!GLOWING && P.disc.z < 0.5) {
        return lit(vec3f(0.0));
      }
      // It ran along the horizon on the inside before it got here. Only gas in there can have sent it.
      wall = rh * 0.999;
    } else if (bound) {
      // It never was outside the ergosphere, which ends at 2 M or closer.
      wall = 2.002;
    }
    let turn = select(turning_radius(start.c, start.Q, r0), 0.0, wall < 1e9);
    if (turn > 0.0) {
      if (!GLOWING && (P.disc.z < 0.5 || turn < P.disc.x)) {
        return lit(vec3f(0.0));
      }
      // It can still end on the disc's inner part or pass through glowing gas, but no further out than this.
      wall = turn * 1.001;
    }
  }
  // From inside the horizon, whatever is left now comes from outside, and for a fast hole much of it winds
  // round many times just above the horizon. Such rays are few and among the brightest, so they get more steps,
  // and more still if the steps are small.
  let from_outside = surface == 0.0 && bl_radius(x, a) < rh && wall >= 1e9;
  let max_steps = i32(P.steps.x * select(1.0, min(8.0 / min(finer(), 1.0), 32.0), from_outside));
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
    var dt = 0.0;
    if (TIMED) {
      dt = 0.5 * h * (upper_t(x, p, a) + upper_t(xn, pn, a));
    }
    if (P.disc.z > 0.5 && x.z * xn.z <= 0.0 && x.z != xn.z) {
      // Crossed the equatorial plane: interpolate to it and test the disc's radii.
      let s = x.z / (x.z - xn.z);
      let xc = mix(x, xn, s);
      let rc = bl_radius(vec3f(xc.xy, 0.0), a);
      if (rc >= P.disc.x && rc <= min(P.disc.y, wall)) {
        let pc = mix(p, pn, s);
        let seen = vec2f(ks_angle(xc, rc, a), ray_time + s * dt);
        let d = disc_light(xc, rc, pc.x, xc.x * pc.z - xc.y * pc.y, abs(pc.w), dot(kerr_field(xc, a).l, pc.yzw), a, seen);
        if (d.w > 0.5) {
          if (GLOWING) {
            general_glow(x, p, xc, pc, s * h, s * dt, a);
          }
          return lit(d.rgb);
        }
      }
    }
    if (GLOWING) {
      general_glow(x, p, xn, pn, h, dt, a);
    }
    ray_time += dt;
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
  var seen = trace(x, p);
  if (STREAKS) {
    // At the disc's rim the pixels' changes mean nothing, but they are large, and so only take the streaks away.
    let light = streaky_light(dpdxFine(disc_spot.at), dpdyFine(disc_spot.at));
    if (disc_spot.t > 0.0) {
      seen.c = light;
    }
  }
  // The gas dims what lies behind it, and has dimmed the jets already.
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
    return shade(seen.c * clear + glowing);
  }
  // The boost alone: the light's energy for the camera (1) over that for the unboosted ship.
  // A pixel covers D times the sky angle the ship would see there (dΩ_ship = D² dΩ_camera).
  let boost_d = 1.0 / max(dot(p, P.ship_u), 1e-3);
  if (edge_x && edge_y) {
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
  return shade(sky(seen.d, dx, dy, P.proj.z * boost_d, g_sky) * clear + glowing);
}
