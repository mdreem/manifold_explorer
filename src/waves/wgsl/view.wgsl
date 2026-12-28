#include "waves/common"

// Linear sRGB of black-body light, as in the black hole (src/bh/blackbody.ts).
@group(0) @binding(1) var<storage, read> blackbody: array<vec4f>;

#include "render/light"
#include "render/stars"
#include "waves/trace"

struct VsOut {
  @builtin(position) clip: vec4f,
  @location(0) ndc: vec2f,
};

@vertex
fn vs(@builtin(vertex_index) i: u32) -> VsOut {
  let xy = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
  var o: VsOut;
  o.clip = vec4f(xy, 0.0, 1.0);
  o.ndc = xy;
  return o;
}

const CELLS = 460.0;
const DENSITY = 0.09;
const SEED = 7.0;
// A telescope gathers more light than an eye, so its stars are this much brighter, and it shows many
// that are too faint for the eye: FAINTER times more in a row each way.
const GATHERS = 90.0;
const FAINTER = 5.0;

fn sky(d: vec3f, dx: vec3f, dy: vec3f, pixel: f32, g: f32) -> vec3f {
  // A faint band, like the Milky Way.
  let band = exp(-pow(dot(d, normalize(vec3f(0.5, 0.35, 0.8))) / 0.2, 2.0));
  return stars(d, dx, dy, pixel, g, CELLS, DENSITY, SEED) + shift_rgb(vec3f(0.5, 0.5, 0.52) * band * 0.02, g);
}

fn shade(c: vec3f) -> vec4f {
  let mapped = vec3f(1.0) - exp(-c * P.quality.y);
  return vec4f(pow(mapped, vec3f(1.0 / 2.2)), 1.0);
}

// Stars as the telescope sees them, in direction d, as dots `size` times the usual width. The field is
// small and the holes' pull hardly changes across it, so the picture is only moved.
fn faint_stars(d: vec3f, size: f32) -> vec3f {
  let pixel = size * P.scope_back.w;
  let dx = P.scope_right.xyz * pixel;
  let dy = -P.scope_up.xyz * pixel;
  // stars() keeps a star's light, which here falls on a smaller piece of the sky.
  let gain = GATHERS * pixel * pixel / (P.back.w * P.back.w);
  return gain * (stars(d, dx, dy, pixel, 1.0, CELLS, DENSITY, SEED)
    + stars(d, dx, dy, pixel, 1.0, CELLS * FAINTER, 0.5 * DENSITY, SEED + 50.0));
}

// What the telescope shows at `at`, from −1 to 1 across it. `d` is the direction that is seen there, and
// `origin` where its light came from as far as the holes' pull goes.
fn telescope(at: vec2f, d: vec3f, origin: vec3f) -> vec3f {
  let now = vec2f(P.theta.w, P.phi.w);
  var light = faint_stars(normalize(origin - wave_shift(d, now)), 2.5);
  // Where each star was before. Places that overlap do not add up.
  var before = vec3f(0.0);
  let count = i32(P.scope_right.w);
  for (var i = 0; i < count; i++) {
    let past = P.trail[i];
    // A star that is pushed further away from the holes: what is seen here comes from closer to them.
    let there = origin - past.z * normalize(P.eye.xyz) - wave_shift(d, past.xy);
    before = max(before, faint_stars(normalize(there), 1.2));
  }
  light = max(light, min(before, vec3f(1.0)) * vec3f(0.10, 0.16, 0.26));
  // The scale bar.
  let bar = P.scope_up.w;
  if (abs(at.y + 0.8) < 0.012 && abs(at.x) < 0.5 * bar) {
    light = vec3f(0.6, 0.5, 0.2);
  }
  return light;
}

@fragment
fn fs(in: VsOut) -> @location(0) vec4f {
  let aspect = P.up.w / P.right.w;
  let across = (in.ndc - P.scope.xy) * vec2f(aspect, 1.0) / max(P.scope.z, 1e-6);
  let inside = P.scope.z > 0.0 && dot(across, across) < 1.0;
  let main = normalize(in.ndc.x / P.right.w * P.right.xyz + in.ndc.y / P.up.w * P.up.xyz - P.back.xyz);
  let zoomed = normalize(P.scope.w * (across.x * P.scope_right.xyz + across.y * P.scope_up.xyz) - P.scope_back.xyz);
  let d = select(main, zoomed, inside);

  // The wave that is here now, and then the holes' pull further out.
  let now = vec2f(P.theta.w, P.phi.w);
  let seen = trace(select(normalize(d - wave_shift(d, now)), d, inside));

  // Taken here, where every pixel passes.
  let pixel = P.back.w;
  let prints = sky_footprint(seen.origin, any(seen.origin != vec3f(0.0)) && !inside, pixel);
  let rim = length(across);
  let line = P.scope.z > 0.0 && abs(rim - 1.0) < 1.5 * fwidth(rim);

  if (line) {
    return shade(vec3f(0.35, 0.45, 0.6));
  }
  if (all(seen.origin == vec3f(0.0))) {
    return shade(vec3f(0.0));
  }
  if (inside) {
    return shade(telescope(across, d, seen.origin));
  }
  let g = select(1.0, seen.frequency, P.turning.w > 0.5);
  return shade(sky(seen.origin, prints[0], prints[1], pixel, g));
}
