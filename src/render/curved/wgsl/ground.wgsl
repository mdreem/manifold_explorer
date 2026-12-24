#include "curved/scene"

// A meadow: the ground itself, with grass and bare earth, and tufts that stand up from it.

struct Instance {
  model: mat4x4f, // object -> world, an isometry of the space
  color: vec4f,   // rgb: brightness
};

// Layers of the materials.
override GRASS: u32 = 0;
override EARTH: u32 = 0;
override TUFT: u32 = 0;
// Metres from the camera up to which there are tufts.
override TUFT_RANGE: f32 = 30.0;

@group(1) @binding(0) var<storage, read> instances: array<Instance>;
@group(2) @binding(0) var materials: texture_2d_array<f32>;
@group(2) @binding(1) var materials_sampler: sampler;

struct GroundIn {
  @location(0) pos: vec4f,
  @location(1) normal: vec4f,
  @location(3) chart: vec3f,  // place on the ground in picture widths
  @location(4) facing: vec3f, // up in the same coordinates
  @location(5) look: vec2f,   // bareness, light that trees and houses let through
};

struct GroundOut {
  @builtin(position) clip: vec4f,
  @location(0) p: vec4f,
  @location(1) n: vec4f,
  @location(2) chart: vec3f,
  @location(3) facing: vec3f,
  @location(4) look: vec2f,
  @location(5) chi: f32,
  @location(6) @interpolate(flat) light: vec2f, // brightness, ±1 for the direct and antipodal image
};

@vertex
fn vs_ground(v: GroundIn, @builtin(instance_index) ii: u32) -> GroundOut {
  let inst = instances[ii];
  let p = frame.view * (inst.model * v.pos);
  let q = pass_info.sign * p;
  let chi = distance_from_camera(q, frame.geom.x) + pass_info.offset;
  var out: GroundOut;
  out.clip = project(q, frame.proj.x, frame.proj.y, chi * frame.geom.y);
  out.p = p;
  out.n = frame.view * (inst.model * v.normal);
  out.chart = v.chart;
  out.facing = v.facing;
  out.look = v.look;
  out.chi = chi;
  out.light = vec2f(inst.color.r, pass_info.sign);
  return out;
}

// Triplanar mapping: pictures projected along the three axes and mixed by how much the ground
// faces each, since a sphere has no flat coordinates of its own. A flat ground needs only one.
struct Planes {
  weight: vec3f,
  p: vec3f,
  dx: vec3f,
  dy: vec3f,
};

fn picture(pl: Planes, layer: u32, scale: f32) -> vec4f {
  let p = pl.p * scale;
  let dx = pl.dx * scale;
  let dy = pl.dy * scale;
  var sum = vec4f(0.0);
  if (pl.weight.x > 0.0) {
    sum += pl.weight.x * textureSampleGrad(materials, materials_sampler, p.yz, layer, dx.yz, dy.yz);
  }
  if (pl.weight.y > 0.0) {
    sum += pl.weight.y * textureSampleGrad(materials, materials_sampler, p.xz, layer, dx.xz, dy.xz);
  }
  if (pl.weight.z > 0.0) {
    sum += pl.weight.z * textureSampleGrad(materials, materials_sampler, p.xy, layer, dx.xy, dy.xy);
  }
  return sum;
}

@fragment
fn fs_ground(in: GroundOut) -> @location(0) vec4f {
  var pl: Planes;
  let f = abs(normalize(in.facing));
  let w = max(f * f * f - 0.05, vec3f(0.0));
  pl.weight = w / (w.x + w.y + w.z);
  pl.p = in.chart;
  pl.dx = dpdx(in.chart);
  pl.dy = dpdy(in.chart);

  let k = frame.geom.x;
  let p = to_model(in.p, k);
  let n = unit_normal(p, in.n);
  let earth = picture(pl, EARTH, 1.0);
  var rgb = earth.rgb;
  let to_camera = in.light.y * (vec4f(0.0, 0.0, 0.0, 1.0) - p.w * p);
  if (gdot(n, to_camera, k) > 0.0) {
    let grass = picture(pl, GRASS, 1.0);
    // The same picture four times as large: patches that hide how often the small one repeats.
    let mean = textureSampleLevel(materials, materials_sampler, vec2f(0.5), GRASS, 16.0).rgb;
    let patches = picture(pl, GRASS, 0.25).rgb / mean;
    var green = grass.rgb * mix(vec3f(1.0), patches, 0.7);
    // Thin grass is drier.
    let dry = smoothstep(0.1, 0.65, in.look.x);
    green = mix(green, dot(green, vec3f(0.35, 0.55, 0.1)) * vec3f(1.45, 1.2, 0.62), 0.75 * dry);
    // Height blending: blades stick out of the earth where the grass is thin, and stones and
    // clods out of the grass, instead of a soft mix of the two.
    let bare = smoothstep(-0.13, 0.13, in.look.x - 0.55 + 0.6 * (earth.a - grass.a));
    rgb = mix(green, earth.rgb, bare);
  } else {
    // Seen from below: the soil that the meadow grows in.
    rgb *= 0.75;
  }
  let light = surface_light(p, n) + frame.light.w;
  return vec4f(haze(rgb * light * in.light.x * in.look.y, in.chi), 1.0);
}

struct TuftIn {
  @location(0) root: vec4f,
  @location(1) corner: vec4f, // from the root to this corner, as a tangent vector
  @location(2) uv: vec2f,
  @location(3) normal: vec4f,
  @location(4) look: vec2f,   // light that trees and houses let through, rank
};

struct TuftOut {
  @builtin(position) clip: vec4f,
  @location(0) p: vec4f,
  @location(1) n: vec4f,
  @location(2) uv: vec2f,
  @location(3) chi: f32,
  @location(4) @interpolate(flat) light: vec2f, // brightness, rank
};

@vertex
fn vs_tuft(v: TuftIn, @builtin(instance_index) ii: u32) -> TuftOut {
  let inst = instances[ii];
  let k = frame.geom.x;
  let root = frame.view * (inst.model * v.root);
  let metres = (distance_from_camera(pass_info.sign * root, k) + pass_info.offset) * frame.proj.z;
  // Every tuft shrinks away at its own distance, so the edge of the tall grass is nowhere to see.
  let reach = TUFT_RANGE * (0.35 + 0.65 * v.look.y);
  let size = 1.0 - smoothstep(0.6 * reach, reach, metres);
  // A tuft is so small that a straight line in the model is as good as a geodesic.
  let p = root + size * (frame.view * (inst.model * v.corner));
  let q = pass_info.sign * p;
  let chi = distance_from_camera(q, k) + pass_info.offset;
  var out: TuftOut;
  out.clip = project(q, frame.proj.x, frame.proj.y, chi * frame.geom.y);
  out.p = p;
  out.n = frame.view * (inst.model * v.normal);
  out.uv = v.uv;
  out.chi = chi;
  out.light = vec2f(inst.color.r * v.look.x, v.look.y);
  return out;
}

@fragment
fn fs_tuft(in: TuftOut) -> @location(0) vec4f {
  let texel = textureSample(materials, materials_sampler, in.uv, TUFT);
  let cover = clamp((texel.a - 0.35) / max(fwidth(texel.a), 0.02) + 0.5, 0.0, 1.0);
  if (cover < 0.05) {
    discard;
  }
  let p = to_model(in.p, frame.geom.x);
  // Lit like the ground it stands on, or the tufts would show as cards of another brightness.
  let light = surface_light(p, unit_normal(p, in.n)) + frame.light.w;
  let tint = mix(vec3f(0.7, 0.78, 0.66), vec3f(0.92, 0.88, 0.76), in.light.y);
  return vec4f(haze(texel.rgb * tint * light * in.light.x, in.chi), cover);
}
