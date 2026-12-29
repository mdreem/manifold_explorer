#include "noise/common"

// Linear sRGB of black-body light, as in the black hole (src/bh/blackbody.ts).
@group(0) @binding(1) var<storage, read> blackbody: array<vec4f>;

@group(0) @binding(12) var planet_sampler: sampler;
@group(0) @binding(13) var planet_map: texture_2d<f32>;
// How much sunlight falls on each part of the wall (wgsl/wall.wgsl), as a multiple of what comes from the sun.
@group(0) @binding(14) var wall_light: texture_2d<f32>;

#include "render/light"
#include "render/stars"
#include "render/quarters"
#include "noise/trace"
#include "noise/galaxies"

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

fn sky(d: vec3f, prints: mat2x3f, pixel: f32, g: f32) -> vec3f {
  if (P.look.w > 0.5) {
    return quarters(d, prints[0], prints[1]);
  }
  let whole = P.look.y > 0.5;
  // A band like the Milky Way, brightest at its middle, which lies behind the ball at the start. Its large shapes
  // and colours show where light comes from even where the galaxies are squeezed too small to see.
  let height = dot(d, normalize(vec3f(-0.5, 0.05, 1.0)));
  let band = exp(-pow(height / 0.2, 2.0));
  let core = exp(-9.0 * (1.0 - dot(d, normalize(vec3f(0.12, 1.0, 0.03)))));
  let glow = vec3f(0.006, 0.012, 0.03) + vec3f(0.03, 0.06, 0.13) * band + vec3f(0.6, 0.3, 0.11) * band * core
    + vec3f(0.07, 0.01, 0.06) * exp(-6.0 * (1.0 - dot(d, normalize(vec3f(0.7, 0.8, 0.5)))))
    + vec3f(0.005, 0.06, 0.055) * exp(-6.0 * (1.0 - dot(d, normalize(vec3f(-0.6, 0.8, -0.5)))));
  let points = stars(d, prints[0], prints[1], pixel, g, 200.0, 0.05, 23.0)
    * toned(select(5000.0, 14800.0, g < 1.0), g, whole);
  return points + shifted(galaxies(d, prints[0], prints[1]) + glow, g, whole);
}

// The Earth, evenly lit, at the place `at` (a unit vector), with its changes to the next pixels.
fn planet(at: vec3f, dx: vec3f, dy: vec3f) -> vec3f {
  // Turned so that Europe and Africa face the camera at the start.
  let p = at.yxz * vec3f(-1.0, 1.0, 1.0);
  let px = dx.yxz * vec3f(-1.0, 1.0, 1.0);
  let py = dy.yxz * vec3f(-1.0, 1.0, 1.0);
  let across = max(length(p.xy), 1e-4);
  let lon = atan2(p.y, p.x) + 0.26;
  let lat = asin(clamp(p.z, -1.0, 1.0));
  // Changes of longitude and latitude to the next pixels, without the jump at 180°.
  let east = vec2f(p.x * px.y - p.y * px.x, p.x * py.y - p.y * py.x) / (across * across);
  let north = vec2f(px.z, py.z) / across;
  let scale = vec2f(0.15915494, -0.31830989);
  let uv = vec2f(0.5, 0.5) + scale * vec2f(lon, lat);
  return 1.6 * textureSampleGrad(planet_map, planet_sampler, uv, scale * vec2f(east.x, north.x), scale * vec2f(east.y, north.y)).rgb;
}

fn wall(at: vec3f) -> vec3f {
  let p = at.xz * (P.behind.y / at.y) / P.behind.z;
  let light = textureSampleLevel(wall_light, planet_sampler, 0.5 + 0.5 * vec2f(p.x, -p.y), 0.0).r;
  return light * vec3f(0.2, 0.188, 0.16);
}

// Where the ray traced back from the camera points, k = −e0 + vⁱ eᵢ, for someone at rest there. Its length is the
// light's frequency for them.
fn aim(ndc: vec2f) -> vec3f {
  let v = unit(vec3f(ndc.x / P.proj.x, ndc.y / P.proj.y, -1.0));
  return (-P.e0 + v.x * P.e1 + v.y * P.e2 + v.z * P.e3).xyz;
}

fn frequency_of(k: vec3f) -> f32 {
  return max(length(k), 1e-6);
}

fn trace_ray(ndc: vec2f) -> vec4f {
  let seen = follow(P.cam.xyz, unit(aim(ndc)));
  return vec4f(seen.where_, f32(seen.what));
}

fn has_direction(what: i32) -> bool {
  return what != LOST;
}

// What a ray shows, on the screen's scale of brightness but before its gamma, so that a mean can be taken.
fn colour(ray: vec4f, prints: mat2x3f, frequency: f32) -> vec3f {
  let what = i32(ray.w);
  if (what == LOST) {
    return vec3f(0.0);
  }
  let g = select(1.0, P.cam.w / frequency, P.look.x > 0.5);
  var light: vec3f;
  if (what == SKY) {
    // A boost narrows what a pixel covers.
    light = sky(ray.xyz, prints, P.proj.z / frequency, g);
  } else if (what == PLANET) {
    light = shifted(planet(ray.xyz, prints[0], prints[1]), g, P.look.y > 0.5);
  } else {
    light = shifted(wall(ray.xyz), g, P.look.y > 0.5);
  }
  return vec3f(1.0) - exp(-light * P.look.z);
}

#include "sparse/passes"
