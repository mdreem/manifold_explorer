#include "curved/scene"
#include "curved/lay"

// Things that stand still and have pictures on them: trees and houses. Like the figures, they are
// built in their own flat space (metres) and laid into the curved one vertex by vertex.

struct Thing {
  model: mat4x4f, // object -> world, an isometry of the space
  tint: vec4f,    // rgb, brightness
  size: vec4f,    // scale, share of the prunable cards that are drawn, how much nearer in depth
  motion: vec4f,  // velocity in units of c, in camera axes; only flat space has moving things
};

// The same as in src/scenery/tree.ts.
const PRUNE_MARGIN = 1.15;

@group(1) @binding(0) var materials: texture_2d_array<f32>;
@group(1) @binding(1) var materials_sampler: sampler;
// How bright each layer is in the near infrared and ultraviolet, relative to the visible, and
// whether it is the ground (1), which stands still even where a moving thing darkens it.
@group(1) @binding(2) var<uniform> beyond: array<vec4f, 64>;
@group(2) @binding(0) var<storage, read> things: array<Thing>;

struct VsIn {
  @location(0) pos: vec3f,
  @location(1) normal: vec4f,
  @location(2) uv: vec2f,
  @location(3) surface: vec4u, // layer, shade, tint, rank
  @location(4) root: vec3f,
};

struct VsOut {
  @builtin(position) clip: vec4f,
  @location(0) p: vec4f,
  @location(1) n: vec4f,
  @location(2) uv: vec2f,
  @location(3) chi: f32,
  @location(4) @interpolate(flat) layer: u32,
  @location(5) color: vec3f,
  @location(6) sent: f32,
};

// Stochastic pruning (Cook, Halstead, Planck and Ryu 2007): far away only the cards of low rank
// are drawn, and they grow so that together they cover the same area. A card shrinks away before
// it is left out, so nothing jumps when you come nearer.
fn pruned(pos: vec3f, root: vec3f, rank: f32, keep: f32) -> vec3f {
  let size = (1.0 - smoothstep(keep, PRUNE_MARGIN * keep, rank)) / sqrt(keep);
  return root + (pos - root) * size;
}

@vertex
fn vs(v: VsIn, @builtin(instance_index) ii: u32) -> VsOut {
  let thing = things[ii];
  let k = frame.geom.x;
  let surface = vec4f(v.surface) / 255.0;
  let pos = pruned(v.pos, v.root, surface.w, thing.size.y);
  let laid = lay(pos * thing.size.x / frame.proj.z, normalize(v.normal.xyz), k);
  let at_rest = frame.view * (thing.model * laid.point);
  let origin = frame.view * thing.model[3];
  let p = vec4f(retarded(at_rest.xyz, origin.xyz, thing.motion.xyz), at_rest.w);
  let q = pass_info.sign * p;
  let chi = distance_from_camera(q, k) + pass_info.offset;
  var out: VsOut;
  out.clip = project_seen(q, chi * (1.0 - thing.size.z));
  out.p = p;
  out.sent = sent_shift(p.xyz, thing.motion.xyz);
  out.n = frame.view * (thing.model * laid.normal);
  out.uv = v.uv;
  out.chi = chi;
  out.layer = v.surface.x;
  out.color = mix(vec3f(1.0), thing.tint.rgb, surface.z) * surface.y * thing.tint.w;
  return out;
}

fn picture(in: VsOut, texel: vec3f) -> vec3f {
  let p = to_model(in.p, frame.geom.x);
  let light = surface_light(p, unit_normal(p, in.n)) + frame.light.w;
  let other = beyond[in.layer];
  let sent = mix(in.sent, 1.0, other.z);
  return arriving_from(texel * in.color * light, other.xy, sent, in.p, in.chi);
}

// For things whose pictures have no holes. Without `discard` and alpha to coverage the GPU knows
// what is hidden before it runs this, and shades every pixel once instead of once per layer.
@fragment
fn fs_opaque(in: VsOut) -> @location(0) vec4f {
  let texel = textureSample(materials, materials_sampler, in.uv, in.layer);
  return vec4f(picture(in, texel.rgb), 1.0);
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
  return vec4f(picture(in, texel.rgb), cover);
}
