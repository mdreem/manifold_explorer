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

fn shade(c: vec3f) -> vec4f {
  let mapped = vec3f(1.0) - exp(-c * P.look.z);
  return vec4f(pow(mapped, vec3f(1.0 / 2.2)), 1.0);
}

@fragment
fn fs(in: VsOut) -> @location(0) vec4f {
  let way = vec3f(in.ndc.x / P.proj.x, in.ndc.y / P.proj.y, -1.0);
  let v = way / sqrt(dot(way, way));
  // The ray traced back from the camera, k = −e0 + vⁱ eᵢ, for someone at rest there.
  let k = -P.e0 + v.x * P.e1 + v.y * P.e2 + v.z * P.e3;
  let seen = follow(P.cam.xyz, k.xyz);
  // For them the light has frequency |k|, and it had |k| / U when it set out far away.
  let frequency = max(length(k.xyz), 1e-6);
  // A boost narrows what a pixel covers.
  let pixel = P.proj.z / frequency;
  // Taken here, where every pixel passes.
  let prints = sky_footprint(seen.sky, seen.what == SKY, pixel);
  if (seen.what == SKY) {
    let g = select(1.0, P.cam.w / frequency, P.look.x > 0.5);
    return shade(sky(seen.sky, prints, pixel, g));
  }
  if (P.look.w > 1.5 && seen.what != LOST) {
    return vec4f(select(vec3f(0.95, 0.5, 0.15), vec3f(0.3, 0.5, 0.95), seen.what == FIRST), 1.0);
  }
  return vec4f(0.0, 0.0, 0.0, 1.0);
}
