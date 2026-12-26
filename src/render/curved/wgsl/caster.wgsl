#include "relativity/motion"
#include "curved/sunmap"

struct Caster {
  map: SunMap,
  sun: vec4f,  // the way to the sun, in the coordinates of the things
  part: vec4f, // the middle of the map (x, z) and 1 / half its side
  laws: vec4f, // 1 with, 0 without: the delay of light, the contraction of what moves
};

@group(0) @binding(0) var<uniform> caster: Caster;

// How things in motion are to be seen.
fn laws() -> Laws {
  return Laws(caster.laws.x > 0.5, caster.laws.y > 0.5);
}

fn map_clip(p: vec3f) -> vec4f {
  let at = on_map(caster.map, p);
  let xy = (vec2f(at.x, -at.z) - vec2f(caster.part.x, -caster.part.y)) * caster.part.z;
  return vec4f(xy, 1.0 - at.y * caster.map.slope.z, 1.0);
}
