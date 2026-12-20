#include "wormhole/common"

@group(0) @binding(1) var<storage, read> table: array<vec2f>;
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
fn stars(d: vec3f, seed: f32) -> vec3f {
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
  let px = max(P.proj.z * n * 0.45, 0.3);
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
  return col;
}

// The upper universe: a cool sky with a pale band. The lower one: warm, with a band of its own
// and a large red-gold nebula, so the view through the throat is easy to tell apart.
fn sky(d: vec3f, side: f32) -> vec3f {
  if (P.look.x > 0.5) {
    let theta = acos(clamp(d.z, -1.0, 1.0));
    let phi = atan2(d.y, d.x);
    let checker = ((i32(floor(phi / (PI / 12.0))) + i32(floor(theta / (PI / 12.0)))) & 1) == 1;
    if (side > 0.0) {
      return select(vec3f(0.05, 0.08, 0.16), vec3f(0.18, 0.28, 0.48), checker);
    }
    return select(vec3f(0.16, 0.07, 0.03), vec3f(0.52, 0.3, 0.12), checker);
  }
  let grain = hash3(floor(d * 300.0) + side).x;
  if (side > 0.0) {
    let band = exp(-pow(dot(d, normalize(vec3f(0.3, 1.0, 0.4))) / 0.18, 2.0));
    return stars(d, 3.0) + vec3f(0.45, 0.5, 0.6) * band * (0.012 + 0.012 * grain);
  }
  let band = exp(-pow(dot(d, normalize(vec3f(-0.6, 0.2, 1.0))) / 0.25, 2.0));
  let neb = exp(-pow(acos(clamp(dot(d, normalize(vec3f(0.2, -0.5, -0.8))), -1.0, 1.0)) / 0.45, 2.0));
  return stars(d, 11.0) * vec3f(1.1, 0.95, 0.8)
    + vec3f(0.7, 0.45, 0.25) * band * (0.015 + 0.015 * grain)
    + vec3f(0.55, 0.18, 0.12) * neb * (0.05 + 0.03 * grain);
}

fn shade(c: vec3f) -> vec4f {
  let mapped = vec3f(1.0) - exp(-c * P.look.y);
  return vec4f(pow(mapped, vec3f(1.0 / 2.2)), 1.0);
}

@fragment
fn fs(in: VsOut) -> @location(0) vec4f {
  let v = normalize(vec3f(in.ndc.x / P.proj.x, in.ndc.y / P.proj.y, -1.0));
  // The ray traced back from the camera, k = −e0 + vⁱ eᵢ. Its spatial part points at the
  // source as the frame at rest sees it (aberration), and since the skies are at rest and
  // there is no potential, the light's shift is g = 1 / (−kᵗ) (Doppler and beaming).
  let k = -P.e0 + v.x * P.e1 + v.y * P.e2 + v.z * P.e3;
  let d = normalize(k.xyz);
  let g = select(1.0, 1.0 / max(-k.w, 1e-4), P.look.z > 0.5 && P.look.x < 0.5);
  let n = P.cam.xyz;
  let c = clamp(dot(d, n), -1.0, 1.0);
  var t = d - c * n;
  if (dot(t, t) < 1e-12) {
    t = P.e2.xyz - dot(P.e2.xyz, n) * n;
  }
  t = normalize(t);
  let alpha = acos(c);
  let count = P.trace.w;
  let u = alpha / PI * (count - 1.0);
  let i0 = u32(clamp(floor(u), 0.0, count - 2.0));
  let f = u - f32(i0);
  let a = table[i0];
  let b = table[i0 + 1u];
  var entry = select(b, a, f < 0.5);
  if (a.y == b.y) {
    entry = vec2f(mix(a.x, b.x, f), a.y);
  }
  if (entry.y == 0.0) {
    return shade(vec3f(0.0));
  }
  let dir = cos(entry.x) * n + sin(entry.x) * t;
  return shade(shift_rgb(sky(dir, entry.y), g));
}
