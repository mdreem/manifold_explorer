#include "curved/scene"
#include "curved/lay"

// Things that stand still and have pictures on them: trees and houses. Like the figures, they are
// built in their own flat space (metres) and laid into the curved one vertex by vertex.

struct Thing {
  model: mat4x4f, // object -> world, an isometry of the space
  tint: vec4f,    // rgb, brightness
  size: vec4f,    // scale, unused
};

@group(1) @binding(0) var materials: texture_2d_array<f32>;
@group(1) @binding(1) var materials_sampler: sampler;
@group(2) @binding(0) var<storage, read> things: array<Thing>;

struct VsIn {
  @location(0) pos: vec3f,
  @location(1) normal: vec4f,
  @location(2) uv: vec2f,
  @location(3) surface: vec4u, // layer, shade, tint
};

struct VsOut {
  @builtin(position) clip: vec4f,
  @location(0) p: vec4f,
  @location(1) n: vec4f,
  @location(2) uv: vec2f,
  @location(3) chi: f32,
  @location(4) @interpolate(flat) layer: u32,
  @location(5) color: vec3f,
};

@vertex
fn vs(v: VsIn, @builtin(instance_index) ii: u32) -> VsOut {
  let thing = things[ii];
  let k = frame.geom.x;
  let laid = lay(v.pos * thing.size.x / frame.proj.z, normalize(v.normal.xyz), k);
  let p = frame.view * (thing.model * laid.point);
  let q = pass_info.sign * p;
  let chi = distance_from_camera(q, k) + pass_info.offset;
  let surface = vec4f(v.surface) / 255.0;
  var out: VsOut;
  out.clip = project(q, frame.proj.x, frame.proj.y, chi * frame.geom.y);
  out.p = p;
  out.n = frame.view * (thing.model * laid.normal);
  out.uv = v.uv;
  out.chi = chi;
  out.layer = v.surface.x;
  out.color = mix(vec3f(1.0), thing.tint.rgb, surface.z) * surface.y * thing.tint.w;
  return out;
}

@fragment
fn fs(in: VsOut) -> @location(0) vec4f {
  let texel = textureSample(materials, materials_sampler, in.uv, in.layer);
  // Leaves: a sharp edge one pixel wide, whatever the size of the picture on the screen. Shrunk
  // pictures have blurred holes, so the threshold is low, or far trees would lose their leaves.
  let cover = clamp((texel.a - 0.35) / max(fwidth(texel.a), 0.02) + 0.5, 0.0, 1.0);
  if (cover < 0.05) {
    discard;
  }
  let p = to_model(in.p, frame.geom.x);
  let light = surface_light(p, unit_normal(p, in.n)) + frame.light.w;
  return vec4f(haze(texel.rgb * in.color * light, in.chi), cover);
}
