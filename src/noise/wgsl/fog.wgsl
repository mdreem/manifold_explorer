// Dips and bumps as coloured fog, laid over the finished picture. The fog is where the potential is far from 0,
// measured by how strong the noise is, so that it also shows weak noise. It is followed along the bent rays, so each lump
// is where light makes it appear.
#include "noise/common"
#include "noise/trace"

// Fog begins at this many times the typical potential, and is thickest at the second number.
const THIN = 0.7;
const THICK = 2.2;
// What it takes away of the light per unit of length at its thickest.
const DENSE = 0.3;
const DIP = vec3f(0.12, 0.32, 1.0);
const BUMP = vec3f(1.0, 0.32, 0.08);

struct Corner {
  @builtin(position) clip: vec4f,
  @location(0) ndc: vec2f,
};

@vertex
fn vs(@builtin(vertex_index) i: u32) -> Corner {
  let xy = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
  return Corner(vec4f(xy, 0.0, 1.0), xy);
}

// Light that the fog on the way to `ndc` sends here, and in alpha what it takes from the light behind it.
@fragment
fn march_fs(in: Corner) -> @location(0) vec4f {
  let start = P.cam.xyz;
  var way = unit(aim(in.ndc));
  let span = crossing(start, way);
  if (span.y <= 0.0 || P.strength.w < 0.5) {
    return vec4f(0.0);
  }
  if (span.x > 0.0 && meet(start, way, span.x).what != SKY) {
    return vec4f(0.0);
  }
  var x = start + span.x * way;
  let h = P.proj.w;
  // From the upper left, as seen by the camera.
  let lamp = unit(P.e2.xyz - 0.6 * P.e1.xyz + 0.5 * P.e3.xyz);
  var light = vec3f(0.0);
  var left = 1.0;
  for (var i = 0; i < MAX_STEPS; i++) {
    x += 0.5 * h * way;
    let field = potential_at(x);
    let value = field.w / P.strength.x;
    let fog = DENSE * smoothstep(THIN, THICK, abs(value));
    if (fog > 0.0) {
      // As if it had a surface, which faces away from its middle: this gives it a shape.
      let out = -sign(value) * field.xyz / max(length(field.xyz), 1e-9);
      let taken = left * (1.0 - exp(-fog * h));
      light += taken * select(BUMP, DIP, value < 0.0) * (0.6 + 0.4 * dot(out, lamp));
      left -= taken;
      if (left < 0.02) {
        break;
      }
    }
    let along = dot(way, field.xyz);
    way = unit(way - (2.0 * h / (1.0 - h * along)) * (field.xyz - along * way));
    x += 0.5 * h * way;
    if (dot(x, x) > BALL * BALL && dot(x, way) > 0.0) {
      break;
    }
  }
  return vec4f(light, 1.0 - left);
}

@group(0) @binding(1) var marched: texture_2d<f32>;
@group(0) @binding(2) var between: sampler;

// Over the picture, which already has its gamma: blended with what the fog leaves of it.
@fragment
fn lay_fs(in: Corner) -> @location(0) vec4f {
  let fog = textureSampleLevel(marched, between, vec2f(0.5 + 0.5 * in.ndc.x, 0.5 - 0.5 * in.ndc.y), 0.0);
  return vec4f(fog.rgb, fog.a);
}
