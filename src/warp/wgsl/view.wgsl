#include "warp/common"

// Linear sRGB of black-body light, as in the black hole (src/bh/blackbody.ts).
@group(0) @binding(1) var<storage, read> blackbody: array<vec4f>;

#include "render/light"
#include "render/stars"
#include "warp/scene"
#include "warp/trace"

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

// What light of a black body at t, shifted by g, is multiplied by to leave only the eighth root of its
// change in brightness, unless the knob asks for all of it.
fn toned(t: f32, g: f32) -> f32 {
  if (P.scene.w > 0.5) {
    return 1.0;
  }
  let y = shift_luminance(bb(g * t)) / shift_luminance(bb(t));
  return pow(y, -7.0 / 8.0);
}

// A colour shifted by g.
fn shifted(c: vec3f, g: f32) -> vec3f {
  if (P.scene.w > 0.5) {
    return shift_rgb(c, g);
  }
  return shift_display(c, g);
}

fn sky(d: vec3f, dx: vec3f, dy: vec3f, pixel: f32, g: f32) -> vec3f {
  // A faint band, like the Milky Way, that crosses the track.
  let band = exp(-pow(dot(d, normalize(vec3f(0.5, 0.35, 0.8))) / 0.2, 2.0));
  // Toned down by what the hottest stars lose and what cool ones gain, so that none outshines all else.
  let points = stars(d, dx, dy, pixel, g, 460.0, 0.09, 7.0) * toned(select(5000.0, 14800.0, g < 1.0), g);
  return points + shifted(vec3f(0.5, 0.5, 0.52) * band * 0.02, g);
}

fn shade(c: vec3f) -> vec4f {
  let mapped = vec3f(1.0) - exp(-c * P.look.y);
  return vec4f(pow(mapped, vec3f(1.0 / 2.2)) * P.look.w, 1.0);
}

fn shift_of(sent: f32) -> f32 {
  return select(1.0, 1.0 / clamp(sent, 1e-4, 1e6), P.look.x > 0.5);
}

@fragment
fn fs(in: VsOut) -> @location(0) vec4f {
  let v = normalize(vec3f(in.ndc.x / P.proj.x, in.ndc.y / P.proj.y, -1.0));
  // The ray traced back from the camera, k = −e0 + vⁱ eᵢ, for someone who drifts with space there.
  let k = -P.e0 + v.x * P.e1 + v.y * P.e2 + v.z * P.e3;
  follow(Ray(P.cam.xyz, k.xyz));

  // How things change from one pixel to the next. Across an edge that means nothing. There, the other
  // way serves, or what a pixel would cover without a bubble. Taken here, where every pixel passes.
  let on_sky = select(0.0, 1.0, seen.what == SKY);
  let d = normalize(seen.q);
  var dx = dpdxFine(d);
  var dy = dpdyFine(d);
  let edge = vec2f(dpdxFine(on_sky), dpdyFine(on_sky)) != vec2f(0.0);
  let on_grid = select(0.0, 1.0, seen.crossed.w > 0.0);
  let gx = dpdxFine(seen.crossed.xy);
  let gy = dpdyFine(seen.crossed.xy);
  let grid_edge = any(vec2f(dpdxFine(on_grid), dpdyFine(on_grid)) != vec2f(0.0));

  // A boost narrows what a pixel covers.
  let pixel = P.proj.z / max(-k.w, 1e-3);
  var light = vec3f(0.0);
  if (seen.what == SKY) {
    if (edge.x && edge.y) {
      let side = select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), abs(d.z) < 0.7);
      dx = normalize(cross(d, side)) * pixel;
      dy = cross(d, dx);
    } else if (edge.x) {
      dx = cross(d, dy);
    } else if (edge.y) {
      dy = cross(d, dx);
    }
    light = sky(d, dx, dy, pixel, shift_of(seen.sent));
  } else if (seen.what == SHIP_HIT) {
    let p = seen.at / P.scene.x - SHIP_AT;
    light = shifted(ship_colour(p, ship_normal(p)), shift_of(seen.sent));
  } else {
    let soft = smoothstep(0.15, 0.6, seen.age * pixel / BEACON);
    let facing = max(-dot(seen.normal, d), 0.0);
    light = shifted(beacon_colour(seen.normal, seen.id, soft, facing), shift_of(seen.sent));
  }
  if (seen.crossed.w > 0.0) {
    let plain = vec2f(seen.crossed.z * pixel);
    let wide = select(max(abs(gx), abs(gy)), plain, grid_edge);
    light += shifted(grid_light(seen.crossed.xy, wide, seen.crossed.z), shift_of(seen.crossed.w));
  }
  light += P.look.z * vec3f(0.25, 0.16, 0.45) * min(seen.glow, 4.0);
  return shade(light);
}
