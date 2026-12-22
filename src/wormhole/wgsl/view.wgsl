#include "wormhole/common"

@group(0) @binding(1) var<storage, read> table: array<vec4f>;
// Linear sRGB of black-body light, as in the black hole (src/bh/blackbody.ts).
@group(0) @binding(2) var<storage, read> blackbody: array<vec4f>;

#include "wormhole/lookup"
#include "render/light"
#include "render/stars"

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

// The upper universe: a cool sky with a pale band. The lower one: warm, with a band of its own
// and a large red-gold nebula, so the view through the throat is easy to tell apart.
// `dx` and `dy` are the ray differentials: how d changes from one pixel to the next. The pixel's
// footprint on the sky is far larger than the pixel itself where lensing squeezes the sky, as at
// the rim of the throat: detail finer than that is averaged away instead of aliasing into noise.
// The light arrives shifted by g; the checker stays unshifted (g = 1).
fn sky(d: vec3f, dx: vec3f, dy: vec3f, side: f32, g: f32) -> vec3f {
  let fp = max(length(dx), length(dy));
  if (P.look.x > 0.5) {
    let theta = acos(clamp(d.z, -1.0, 1.0));
    let phi = atan2(d.y, d.x);
    let checker = ((i32(floor(phi / (PI / 12.0))) + i32(floor(theta / (PI / 12.0)))) & 1) == 1;
    let blur = smoothstep(0.04, 0.2, fp);
    if (side > 0.0) {
      let dark = vec3f(0.05, 0.08, 0.16);
      let light = vec3f(0.18, 0.28, 0.48);
      return mix(select(dark, light, checker), 0.5 * (dark + light), blur);
    }
    let dark = vec3f(0.16, 0.07, 0.03);
    let light = vec3f(0.52, 0.3, 0.12);
    return mix(select(dark, light, checker), 0.5 * (dark + light), blur);
  }
  let grain = mix(hash3(floor(d * 300.0) + side).x, 0.5, smoothstep(0.004, 0.02, fp));
  if (side > 0.0) {
    let band = exp(-pow(dot(d, normalize(vec3f(0.3, 1.0, 0.4))) / 0.18, 2.0));
    return stars(d, dx, dy, P.proj.z, g, 420.0, 0.06, 3.0)
      + shift_rgb(vec3f(0.45, 0.5, 0.6) * band * (0.012 + 0.012 * grain), g);
  }
  let band = exp(-pow(dot(d, normalize(vec3f(-0.6, 0.2, 1.0))) / 0.25, 2.0));
  let neb = exp(-pow(acos(clamp(dot(d, normalize(vec3f(0.2, -0.5, -0.8))), -1.0, 1.0)) / 0.45, 2.0));
  let glow = vec3f(0.7, 0.45, 0.25) * band * (0.015 + 0.015 * grain)
    + vec3f(0.55, 0.18, 0.12) * neb * (0.05 + 0.03 * grain);
  return stars(d, dx, dy, P.proj.z, g, 420.0, 0.06, 11.0) * vec3f(1.1, 0.95, 0.8)
    + shift_rgb(glow, g);
}

fn shade(c: vec3f) -> vec4f {
  let mapped = vec3f(1.0) - exp(-c * P.look.y);
  return vec4f(pow(mapped, vec3f(1.0 / 2.2)), 1.0);
}

// The object's colour where the ray meets it, given the outward normal there.
fn object(nrm: vec3f) -> vec3f {
  let m = P.obj.xyz;
  // A fixed frame on the planet: a pole perpendicular to m, a face towards increasing ℓ (the
  // throat, from the far side), and a sun off to one side of it.
  let face = sign(P.look.z) * m;
  var pole = vec3f(0.0, 0.0, 1.0) - m.z * m;
  if (dot(pole, pole) < 1e-6) {
    pole = vec3f(0.0, 1.0, 0.0) - m.y * m;
  }
  pole = normalize(pole);
  let east = cross(pole, m);
  let sun = normalize(0.55 * face + 0.75 * east + 0.35 * pole);
  let lat = asin(clamp(dot(nrm, pole), -1.0, 1.0));
  let lon = atan2(dot(nrm, east), dot(nrm, face));
  // Pale blue-green with bands by latitude and a dark meridian stripe, so turning is visible.
  let band = 0.5 + 0.5 * cos(lat * 9.0);
  var base = mix(vec3f(0.18, 0.42, 0.5), vec3f(0.55, 0.85, 0.8), band);
  if (abs(lon) < 0.12) {
    base = vec3f(0.95, 0.95, 0.9);
  }
  let lit = max(dot(nrm, sun), 0.0);
  let col = base * (0.06 + 1.4 * lit);
  return col * 2.5;
}

@fragment
fn fs(in: VsOut) -> @location(0) vec4f {
  let v = normalize(vec3f(in.ndc.x / P.proj.x, in.ndc.y / P.proj.y, -1.0));
  // The ray traced back from the camera, k = −e0 + vⁱ eᵢ. Its spatial part points at the
  // source as the frame at rest sees it (aberration), and since the skies are at rest and
  // there is no potential, the light's shift is g = 1 / (−kᵗ) (Doppler and beaming).
  let k = -P.e0 + v.x * P.e1 + v.y * P.e2 + v.z * P.e3;
  let d = normalize(k.xyz);
  let ddx = dpdx(d);
  let ddy = dpdy(d);
  let boost_d = 1.0 / max(-k.w, 1e-4);
  let g = select(1.0, boost_d, P.look.w > 0.5 && P.look.x < 0.5);
  let n = P.cam.xyz;
  let c = dot(d, n);
  var t = d - c * n;
  let tl = length(t);
  // atan2 rather than acos: acos loses precision next to straight ahead / straight back.
  let alpha = atan2(tl, c);
  if (tl < 1e-6) {
    t = P.e2.xyz - dot(P.e2.xyz, n) * n;
  }
  t = normalize(t);
  if (P.obj.w > 0.0) {
    for (var i = 1u; i <= passes(alpha); i++) {
      let hit = strike(pass_by(alpha, i), n, t);
      if (hit.w > 0.0) {
        return shade(shift_rgb(object(hit.xyz), g));
      }
    }
  }
  let entry = sky_angle(alpha);
  let turn = entry.z;
  if (entry.y == 0.0) {
    return shade(vec3f(0.0));
  }
  let dir = cos(entry.x) * n + sin(entry.x) * t;
  // Ray differentials, exactly: a step on the screen moves d by ddx or ddy. Its part along α
  // turns the sky direction by `turn`; its part around the centre goes from a circle of radius
  // sin α to one of radius sin φ. (A boost's aberration is already in ddx and ddy.)
  let along = cos(alpha) * t - sin(alpha) * n;
  let out = cos(entry.x) * t - sin(entry.x) * n;
  let around = cross(n, t);
  let widen = sin(entry.x) / max(sin(alpha), 1e-6);
  let dx = turn * dot(ddx, along) * out + widen * dot(ddx, around) * around;
  let dy = turn * dot(ddy, along) * out + widen * dot(ddy, around) * around;
  return shade(sky(dir, dx, dy, entry.y, g));
}
