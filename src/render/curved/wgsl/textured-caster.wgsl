#include "curved/caster"
#include "curved/thing"

// The things of textured.wgsl, drawn into a shadow map.

@group(1) @binding(0) var materials: texture_2d_array<f32>;
@group(1) @binding(1) var materials_sampler: sampler;

struct VsOut {
  @builtin(position) clip: vec4f,
  @location(0) uv: vec2f,
  @location(1) @interpolate(flat) layer: u32,
};

@vertex
fn vs(v: VsIn, @builtin(instance_index) ii: u32) -> VsOut {
  let thing = things[ii];
  let x = pruned(v.pos, v.root, f32(v.surface.w) / 255.0, thing.size.y) * thing.size.x;
  let turn = mat3x3f(thing.model[0].xyz, thing.model[1].xyz, thing.model[2].xyz);
  let origin = thing.model[3].xyz;
  var at = turn * x;
  var p = origin + at;
  let speed = length(thing.motion.xyz);
  if (speed > 0.0) {
    let ship = aboard(origin, thing.motion.xyz, laws());
    at = as_built(ship, at);
    let here = received(caster.sun.xyz, ship.v).xyz;
    let up = caster.map.up.xyz;
    if (v.normal.w > 0.5) {
      // A wheel, as it had turned when it stopped the light, give or take what its rim rises then.
      let when = blocks_when(ship, at, here, up);
      let on = on_wheel(x, v.root, thing.size.w + speed * when / v.root.y, speed);
      at = as_built(ship, turn * on.x);
    }
    p = casts_at(ship, origin, at, here, caster.sun.xyz, up);
  }
  return VsOut(map_clip(p), v.uv, v.surface.x);
}

// Between the leaves the sun shines through.
@fragment
fn fs(in: VsOut) {
  if (textureSample(materials, materials_sampler, in.uv, in.layer).a < 0.4) {
    discard;
  }
}
