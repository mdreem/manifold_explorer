#include "wormhole/common"

@group(0) @binding(1) var<storage, read> table: array<vec4f>;
// Linear sRGB of black-body light, as in the black hole (src/bh/blackbody.ts).
@group(0) @binding(2) var<storage, read> blackbody: array<vec4f>;

#include "render/light"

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

fn hash3(p: vec3f) -> vec3f {
  var q = fract(p * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yxx) * q.zyx);
}

// Stars on a cube-map grid, one per cell at most, jittered; `seed` makes each universe's own.
fn stars(d: vec3f, seed: f32, fp: f32) -> vec3f {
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
  let n = 420.0;
  let g = (uv * 0.5 + 0.5) * n;
  let cell = floor(g);
  var col = vec3f(0.0);
  let spread = max(fp * n * 0.45, 0.3);
  let px = min(spread, 3.0);
  for (var dy = -1; dy <= 1; dy++) {
    for (var dx = -1; dx <= 1; dx++) {
      let c = cell + vec2f(f32(dx), f32(dy));
      let h = hash3(vec3f(c, face * 17.0 + seed));
      if (h.z > 0.06) {
        continue;
      }
      let centre = c + 0.2 + 0.6 * h.xy;
      let dist = length(g - centre);
      let m = pow(h.z / 0.06, 6.0) * 3.0;
      let w = exp(-0.5 * dist * dist / (px * px)) / (px * px);
      let tint = mix(vec3f(1.0, 0.62, 0.38), vec3f(0.72, 0.84, 1.0), fract(h.x * 7.13 + h.y * 3.7));
      col += tint * (0.04 * m * w);
    }
  }
  // Blurred wider than the 3 × 3 cells summed: their mean brightness instead.
  return mix(col, vec3f(0.0052, 0.0052, 0.0058), smoothstep(1.5, 3.0, spread));
}

// The upper universe: a cool sky with a pale band. The lower one: warm, with a band of its own
// and a large red-gold nebula, so the view through the throat is easy to tell apart.
// `fp` is the pixel's footprint on the sky (rad): far larger than the pixel itself where
// the lensing magnifies strongly, as at the rim of the throat. Detail finer than that is
// averaged away instead of aliasing into noise.
fn sky(d: vec3f, side: f32, fp: f32) -> vec3f {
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
    return stars(d, 3.0, fp) + vec3f(0.45, 0.5, 0.6) * band * (0.012 + 0.012 * grain);
  }
  let band = exp(-pow(dot(d, normalize(vec3f(-0.6, 0.2, 1.0))) / 0.25, 2.0));
  let neb = exp(-pow(acos(clamp(dot(d, normalize(vec3f(0.2, -0.5, -0.8))), -1.0, 1.0)) / 0.45, 2.0));
  return stars(d, 11.0, fp) * vec3f(1.1, 0.95, 0.8)
    + vec3f(0.7, 0.45, 0.25) * band * (0.015 + 0.015 * grain)
    + vec3f(0.55, 0.18, 0.12) * neb * (0.05 + 0.03 * grain);
}

fn shade(c: vec3f) -> vec4f {
  let mapped = vec3f(1.0) - exp(-c * P.look.y);
  return vec4f(pow(mapped, vec3f(1.0 / 2.2)), 1.0);
}

// The object: a small planet of radius R centred on the shell ℓ = ℓ_obj in direction m. Space
// is close to flat across it, so near the point where a ray crosses that shell the ray is
// taken as a straight line in the local orthonormal frame (radial unit = direction of
// increasing ℓ, which is p itself in the picture) and hit against a ball. Returns the colour
// and 1 in w on a hit, 0 in w on a miss.
fn object(phi: f32, a: f32, n: vec3f, t: vec3f) -> vec4f {
  let p = cos(phi) * n + sin(phi) * t;
  let tp = -sin(phi) * n + cos(phi) * t;
  let w = cos(a) * p + sin(a) * tp;
  let m = P.obj.xyz;
  let big = P.obj.w;
  let r = radius(P.look.z).x;
  // Offset of the crossing from the centre, in the shell's tangent plane at m.
  let u = r * (p - dot(p, m) * m);
  let uw = dot(u, w);
  let d2 = dot(u, u) - uw * uw;
  if (d2 > big * big) {
    return vec4f(0.0);
  }
  let s = -uw - sqrt(big * big - d2);
  let nrm = (u + s * w) / big;
  // A fixed frame on the planet: a pole perpendicular to m, and a sun off to one side.
  var pole = vec3f(0.0, 0.0, 1.0) - m.z * m;
  if (dot(pole, pole) < 1e-6) {
    pole = vec3f(0.0, 1.0, 0.0) - m.y * m;
  }
  pole = normalize(pole);
  let east = cross(pole, m);
  let sun = normalize(0.55 * m + 0.75 * east + 0.35 * pole);
  let lat = asin(clamp(dot(nrm, pole), -1.0, 1.0));
  let lon = atan2(dot(nrm, east), dot(nrm, m));
  // Pale blue-green with bands by latitude and a dark meridian stripe, so turning is visible.
  let band = 0.5 + 0.5 * cos(lat * 9.0);
  var base = mix(vec3f(0.18, 0.42, 0.5), vec3f(0.55, 0.85, 0.8), band);
  if (abs(lon) < 0.12) {
    base = vec3f(0.95, 0.95, 0.9);
  }
  let lit = max(dot(nrm, sun), 0.0);
  let col = base * (0.06 + 1.4 * lit);
  return vec4f(col * 2.5, 1.0);
}

@fragment
fn fs(in: VsOut) -> @location(0) vec4f {
  let v = normalize(vec3f(in.ndc.x / P.proj.x, in.ndc.y / P.proj.y, -1.0));
  // The ray traced back from the camera, k = −e0 + vⁱ eᵢ. Its spatial part points at the
  // source as the frame at rest sees it (aberration), and since the skies are at rest and
  // there is no potential, the light's shift is g = 1 / (−kᵗ) (Doppler and beaming).
  let k = -P.e0 + v.x * P.e1 + v.y * P.e2 + v.z * P.e3;
  let d = normalize(k.xyz);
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
  let count = P.trace.w;
  let u = alpha / PI * (count - 1.0);
  let i0 = u32(clamp(floor(u), 0.0, count - 2.0));
  let f = u - f32(i0);
  let a = table[2u * i0];
  let b = table[2u * i0 + 2u];
  if (P.obj.w > 0.0) {
    let a2 = table[2u * i0 + 1u];
    let b2 = table[2u * i0 + 3u];
    // Crossings: interpolated where both neighbours agree on how many, else the nearer one.
    var h1 = select(b.zw, a.zw, f < 0.5);
    var h2 = select(b2.xy, a2.xy, f < 0.5);
    var hits = select(b2.z, a2.z, f < 0.5);
    if (a2.z == b2.z) {
      h1 = mix(a.zw, b.zw, f);
      h2 = mix(a2.xy, b2.xy, f);
    }
    if (hits > 0.5) {
      let o = object(h1.x, h1.y, n, t);
      if (o.w > 0.0) {
        return shade(shift_rgb(o.xyz, g));
      }
    }
    if (hits > 1.5) {
      let o = object(h2.x, h2.y, n, t);
      if (o.w > 0.0) {
        return shade(shift_rgb(o.xyz, g));
      }
    }
  }
  var entry = select(b.xy, a.xy, f < 0.5);
  // How fast the sky angle turns with α here (a ray differential), times the pixel's size.
  // Under a boost a pixel covers D times the angle at rest (dΩ_rest = D² dΩ_seen; D = boost_d).
  var fp = P.proj.z * boost_d;
  if (a.y == b.y) {
    entry = vec2f(mix(a.x, b.x, f), a.y);
    fp = max(fp, abs(b.x - a.x) / (PI / (count - 1.0)) * P.proj.z * boost_d);
  }
  if (entry.y == 0.0) {
    return shade(vec3f(0.0));
  }
  let dir = cos(entry.x) * n + sin(entry.x) * t;
  return shade(shift_rgb(sky(dir, entry.y, fp), g));
}
