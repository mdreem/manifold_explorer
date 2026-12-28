#include "neutron/common"

// Linear sRGB of black-body light, as in the black hole (src/bh/blackbody.ts).
@group(0) @binding(1) var<storage, read> blackbody: array<vec4f>;

#include "render/light"
#include "render/stars"
#include "neutron/trace"
#include "neutron/shift"
#include "neutron/ground"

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

fn sky(d: vec3f, dx: vec3f, dy: vec3f, pixel: f32, g: f32) -> vec3f {
  // A faint band, like the Milky Way.
  let band = exp(-pow(dot(d, normalize(vec3f(0.3, 0.5, 0.8))) / 0.2, 2.0));
  return stars(d, dx, dy, pixel, g, 300.0, 0.09, 11.0) + shift_rgb(vec3f(0.5, 0.5, 0.52) * band * 0.018, g);
}

fn shade(c: vec3f) -> vec4f {
  let mapped = vec3f(1.0) - exp(-c * P.look.z);
  return vec4f(pow(mapped, vec3f(1.0 / 2.2)), 1.0);
}

@fragment
fn fs(in: VsOut) -> @location(0) vec4f {
  let v = normalize(vec3f(in.ndc.x / P.proj.x, in.ndc.y / P.proj.y, -1.0));
  // The ray traced back from the camera, k = −e0 + vⁱ eᵢ, for someone held in place there.
  let k = -P.e0 + v.x * P.e1 + v.y * P.e2 + v.z * P.e3;
  let q = k.xyz;
  let seen = follow(q);

  // How the end changes from one pixel to the next. Across the star's edge that means nothing. There, the other
  // way serves, or what a pixel would cover without gravity. Taken here, where every pixel passes.
  let hit = select(0.0, 1.0, seen.hit);
  var dx = dpdxFine(seen.d);
  var dy = dpdyFine(seen.d);
  let edge = vec2f(dpdxFine(hit), dpdyFine(hit)) != vec2f(0.0);
  // A boost narrows or widens what a pixel covers.
  let pixel = P.proj.z / max(length(q), 1e-3);
  if (edge.x && edge.y) {
    let side = select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), abs(seen.d.z) < 0.7);
    dx = normalize(cross(seen.d, side)) * pixel;
    dy = cross(seen.d, dx);
  } else if (edge.x) {
    dx = cross(seen.d, dy);
  } else if (edge.y) {
    dy = cross(seen.d, dx);
  }
  let shifted = P.look.x > 0.5;
  if (!seen.hit) {
    return shade(sky(seen.d, dx, dy, pixel, select(1.0, 1.0 / far_frequency(q), shifted)));
  }
  // Seen is the ground as it was when the light left. Turned back by that angle, it is a place on the star.
  let angle = P.star.z - P.star.y * seen.delay;
  let c = cos(angle);
  let s = sin(angle);
  let back = mat3x3f(vec3f(c, -s, 0.0), vec3f(s, c, 0.0), vec3f(0.0, 0.0, 1.0));
  let g = select(1.0, ground_shift(q, seen.d), shifted);
  return shade(ground_light(back * seen.d, back * dx, back * dy, g));
}
