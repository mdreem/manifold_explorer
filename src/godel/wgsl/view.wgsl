#include "godel/common"

// Linear sRGB of black-body light, as in the black hole (src/bh/blackbody.ts).
@group(0) @binding(1) var<storage, read> blackbody: array<vec4f>;

#include "render/light"
#include "render/stars"
#include "godel/garden"
#include "godel/people"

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

fn shifted(c: vec3f, g: f32) -> vec3f {
  if (P.look.x < 0.5) {
    return c;
  }
  if (P.look.y > 0.5) {
    return shift_rgb(c, g);
  }
  return shift_display(c, g);
}

// Stars at rest on level sheets, this far apart (m).
const SHEETS = 8;
const SHEET_FIRST = 7.0;
const SHEET_GAP = 5.0;
const STAR_CELL = 2.2;
const STAR_LIGHT = 6e-5;

@fragment
fn fs(in: VsOut) -> @location(0) vec4f {
  let v = normalize(vec3f(in.ndc.x / P.proj.x, in.ndc.y / P.proj.y, -1.0));
  // The ray traced back from the camera, k = −e0 + vⁱ eᵢ, for someone at rest with the matter there.
  let k = -P.e0 + v.x * P.e1 + v.y * P.e2 + v.z * P.e3;
  let sent = length(k.xyz);
  let d = k.xyz / sent;
  let r = ray_towards(d);
  let boost = 1.0 / sent;
  // A boost narrows what a pixel covers.
  let pixel = P.proj.z / max(sent, 1e-3);

  hit = Hit(1e9, NOTHING, vec3f(0.0), vec2f(0.0), 0.0, 1.0);
  meet_earth(r);
  meet_lanterns(r);
  meet_standing(r, 0);
  meet_standing(r, 1);
  meet_standing(r, 2);
  meet_walker(r);

  // Everything level is crossed once, however often the ray goes round. Pixels compare what they see with
  // their neighbours, so this is worked out for all of them.
  let climb = steep(r);
  var light = vec3f(0.0);
  for (var i = 0; i < SHEETS; i++) {
    let height = SHEET_FIRST + SHEET_GAP * f32(i);
    let z = select(-height, height, climb > 0.0) - P.cam.z;
    let h = angle_at(r, max(z / climb, 0.0));
    let at = in_garden(r, h) / STAR_CELL;
    let dx = dpdxFine(at);
    let dy = dpdyFine(at);
    if (P.scene.z > 0.5 && z * climb > 0.0 && h < hit.h) {
      let near = 4.0 * pixel / STAR_CELL;
      light += star_layer(at, dx, dy, near, boost, vec3f(1.0), 1.0, 0.45, STAR_LIGHT, f32(i) + select(50.0, 0.0, climb > 0.0));
    }
  }
  light = select(light, light * pow(shift_luminance(bb(6500.0 * boost)) / shift_luminance(bb(6500.0)), -7.0 / 8.0), P.look.x > 0.5 && P.look.y < 0.5);

  let away = length_at(r, hit.h);
  if (hit.what == EARTH) {
    light = earth_colour(hit.at, d, pixel * away / P.earth.w);
  } else if (hit.what == LANTERN) {
    light = lantern_colour(hit.at, hit.id);
  } else if (hit.what == PERSON) {
    // An atlas of 1024 pixels covers some 3 m of clothes.
    light = person_colour(hit.uv, hit.at, hit.id, log2(max(pixel * away * 340.0, 1.0)));
  } else if (hit.what == CLOCK) {
    light = clock_colour(hit.at.xy, hit.id);
  }
  if (hit.what != NOTHING) {
    light = shifted(light, boost * hit.shift);
  }

  let below = -P.cam.z / climb;
  let floor_h = angle_at(r, max(below, 0.0));
  let tile = in_garden(r, floor_h);
  let wide = max(abs(dpdxFine(tile)), abs(dpdyFine(tile)));
  if (P.scene.x > 0.5 && below > 0.0 && floor_h < hit.h) {
    let f = floor_colour(tile, wide);
    light = mix(light, shifted(f.rgb, boost), f.a);
  }

  let mapped = vec3f(1.0) - exp(-light * P.look.z * 1.3);
  return vec4f(pow(mapped, vec3f(1.0 / 2.2)) * P.look.w, 1.0);
}
