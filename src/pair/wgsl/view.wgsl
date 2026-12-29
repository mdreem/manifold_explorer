#include "pair/common"

// Linear sRGB of black-body light, as in the black hole (src/bh/blackbody.ts).
@group(0) @binding(1) var<storage, read> blackbody: array<vec4f>;

#include "render/light"
#include "render/stars"
#include "pair/trace"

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

const DEGREE = 0.01745329;

// How much of a pixel that spans `wide` a line at every multiple of `every` covers. Lines are `thick`.
fn lines(at: f32, every: f32, thick: f32, wide: f32) -> f32 {
  let off = abs(at - every * round(at / every));
  let w = max(wide, 1e-6);
  let part = clamp((0.5 * (thick + w) - off) / w, 0.0, 1.0) * min(thick / w, 1.0);
  // Too fine to tell apart: their mean.
  return mix(part, thick / every, smoothstep(0.3, 1.0, w / every));
}

// A sky to measure by: a colour for each quarter of what is ahead at the start (+y), darker for what is
// behind, with lines every 15 degrees.
fn quarters(d: vec3f, dx: vec3f, dy: vec3f) -> vec3f {
  let upper = select(vec3f(0.05, 0.35, 0.16), vec3f(0.06, 0.2, 0.5), d.x < 0.0);
  let lower = select(vec3f(0.42, 0.3, 0.03), vec3f(0.42, 0.07, 0.07), d.x < 0.0);
  let base = select(lower, upper, d.z > 0.0) * select(0.35, 1.0, d.y > 0.0);
  let out = max(length(d.xy), 1e-4);
  let size = length(vec2f(length(dx), length(dy))) * 0.7;
  let height = lines(asin(clamp(d.z, -1.0, 1.0)), 15.0 * DEGREE, 0.5 * DEGREE, size);
  // Lines of longitude keep their width up to the poles.
  let around = lines(atan2(d.x, d.y), 15.0 * DEGREE, 0.5 * DEGREE / out, size / out);
  return mix(base, vec3f(0.75), 0.8 * max(height, around));
}

fn sky(d: vec3f, prints: mat2x3f, pixel: f32, g: f32) -> vec3f {
  if ((i32(P.look.w) & 1) == 1) {
    return quarters(d, prints[0], prints[1]);
  }
  let whole = P.look.y > 0.5;
  // The glow of stars too faint to see one by one: a band like the Milky Way, brightest at its middle, which
  // lies behind the holes at the start. It shows the shadows, and how light is bent, better than points can.
  let band = exp(-pow(dot(d, normalize(vec3f(-0.35, 0.02, 1.0))) / 0.16, 2.0));
  let core = exp(-20.0 * (1.0 - dot(d, normalize(vec3f(0.16, 1.0, 0.0364)))));
  let glow = vec3f(0.42, 0.5, 0.62) * (0.011 + 0.03 * band) + vec3f(0.95, 0.72, 0.5) * 0.13 * band * core;
  // Toned down by what the hottest stars lose and what cool ones gain, so that none outshines all else.
  let points = stars(d, prints[0], prints[1], pixel, g, 520.0, 0.14, 11.0)
    * toned(select(5000.0, 14800.0, g < 1.0), g, whole);
  return points + shifted(glow, g, whole);
}

// The ray traced back from the camera, k = −e0 + vⁱ eᵢ, for someone at rest there.
fn aim(ndc: vec2f) -> vec3f {
  let way = vec3f(ndc.x / P.proj.x, ndc.y / P.proj.y, -1.0);
  let v = way / sqrt(dot(way, way));
  return (-P.e0 + v.x * P.e1 + v.y * P.e2 + v.z * P.e3).xyz;
}

// For someone at rest the light has frequency |k|, and it had |k| / U when it set out far away.
fn frequency_of(k: vec3f) -> f32 {
  return max(length(k), 1e-6);
}

// What a ray shows, on the screen's scale of brightness but before its gamma, so that a mean can be taken.
// `prints`: how the direction on the sky changes from pixel to pixel.
fn colour(ray: vec4f, prints: mat2x3f, frequency: f32) -> vec3f {
  let what = i32(ray.w);
  if (what == SKY) {
    let g = select(1.0, P.cam.w / frequency, P.look.x > 0.5);
    // A boost narrows what a pixel covers.
    let light = sky(ray.xyz, prints, P.proj.z / frequency, g);
    return vec3f(1.0) - exp(-light * P.look.z);
  }
  if (P.look.w > 1.5 && what != LOST) {
    return pow(select(vec3f(0.95, 0.5, 0.15), vec3f(0.3, 0.5, 0.95), what == FIRST), vec3f(2.2));
  }
  return vec3f(0.0);
}

// First pass: where the ray through the middle of each pixel ends.
@fragment
fn trace_fs(in: VsOut) -> @location(0) vec4f {
  let seen = follow(P.cam.xyz, aim(in.ndc));
  return vec4f(seen.sky, f32(seen.what));
}

// What the first pass found.
@group(0) @binding(2) var rays: texture_2d<f32>;

#include "pair/edges"

// Second pass: colours, with more rays where one is not enough.
@fragment
fn fs(in: VsOut) -> @location(0) vec4f {
  let at = vec2i(in.clip.xy);
  let ray = textureLoad(rays, at, 0);
  let frequency = frequency_of(aim(in.ndc));
  // Taken here, where every pixel passes.
  let prints = sky_footprint(ray.xyz, i32(ray.w) == SKY, P.proj.z / frequency);
  var c: vec3f;
  if (P.more.x > 0.5 && is_edge(at, ray)) {
    c = several(in.ndc, ray);
  } else {
    c = colour(ray, prints, frequency);
  }
  return vec4f(pow(c, vec3f(1.0 / 2.2)), 1.0);
}
