#include "curved/caster"
#include "curved/figure"

// The figures of skinned.wgsl, drawn into a shadow map in the pose in which they stop the light.

@vertex
fn vs(v: VsIn, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f {
  let figure = figures[ii];
  let turn = mat3x3f(figure.model[0].xyz, figure.model[1].xyz, figure.model[2].xyz);
  let origin = figure.model[3].xyz;
  let ship = aboard(origin, figure.motion.xyz, laws());
  let here = received(caster.sun.xyz, ship.v).xyz;
  let up = caster.map.up.xyz;
  let frames = f32(clip.walk_frames);
  let first = play(0u, clip.walk_frames, figure.clip.x, v.joints, v.weights);
  var at = as_built(ship, turn * (vec4f(v.pos, 1.0) * first.m));
  let when = figure.clip.x + figure.motion.w * blocks_when(ship, at, here, up);
  let pose = play(0u, clip.walk_frames, when - frames * floor(when / frames), v.joints, v.weights);
  at = as_built(ship, turn * (vec4f(v.pos, 1.0) * pose.m));
  return map_clip(casts_at(ship, origin, at, here, caster.sun.xyz, up));
}
