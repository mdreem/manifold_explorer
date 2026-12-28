// Runs the shipped formulas for a list of rays, for view.gpu.test.ts.
#include "godel/common"

@group(0) @binding(1) var<storage, read> blackbody: array<vec4f>;
#include "render/light"
#include "godel/garden"
#include "godel/people"

@group(0) @binding(9) var<storage, read> starts: array<vec4f>;  // direction, length
@group(0) @binding(10) var<storage, read_write> found: array<vec4f>;

@compute @workgroup_size(64)
fn paths(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&starts)) {
    return;
  }
  let r = ray_towards(starts[id.x].xyz);
  let h = angle_at(r, starts[id.x].w);
  let n = near(r, P.earth.xy, h);
  found[2u * id.x] = vec4f(in_garden(r, h), ago(r, h), n.later);
  found[2u * id.x + 1u] = vec4f(n.at, 0.0, 0.0);
}

@compute @workgroup_size(64)
fn hits(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&starts)) {
    return;
  }
  let r = ray_towards(starts[id.x].xyz);
  hit = Hit(1e9, NOTHING, vec3f(0.0), vec2f(0.0), 0.0, 1.0);
  meet_earth(r);
  meet_lanterns(r);
  for (var i = 0; i < 3; i++) {
    meet_standing(r, i);
  }
  meet_walker(r);
  found[2u * id.x] = vec4f(length_at(r, hit.h), f32(hit.what), hit.id, hit.shift);
  found[2u * id.x + 1u] = vec4f(hit.at, 0.0);
}
