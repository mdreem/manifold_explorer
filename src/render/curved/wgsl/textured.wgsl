#include "curved/scene"
#include "curved/lay"

// Things that stand still and have pictures on them: trees and houses. Like the figures, they are
// built in their own flat space (metres) and laid into the curved one vertex by vertex.

#include "curved/thing"

@group(1) @binding(0) var materials: texture_2d_array<f32>;
@group(1) @binding(1) var materials_sampler: sampler;
// How bright each layer is in the near infrared and ultraviolet, relative to the visible, how warm
// it is, relative to WARM, and whether it is the ground (1), which stands still even where a moving
// thing darkens it.
@group(1) @binding(2) var<uniform> beyond: array<vec4f, 64>;

struct VsOut {
  @builtin(position) clip: vec4f,
  @location(0) p: vec4f,
  @location(1) n: vec4f,
  @location(2) uv: vec2f,
  @location(3) chi: f32,
  @location(4) @interpolate(flat) layer: u32,
  @location(5) color: vec3f,
  @location(6) by: vec4f,  // the Shifts of a moving thing
  @location(7) sun: vec3f, // where a moving thing gets its sunlight from
  @location(8) @interpolate(flat) moves: u32,
  @location(9) casts: vec3f, // where it is in the shadow map of moving things
};

@vertex
fn vs(v: VsIn, @builtin(instance_index) ii: u32) -> VsOut {
  let thing = things[ii];
  let k = curvature();
  let surface = vec4f(v.surface) / 255.0;
  let pos = pruned(v.pos, v.root, surface.w, thing.size.y);
  let laid = lay(pos * thing.size.x / frame.proj.z, normalize(v.normal.xyz), k);
  var p = frame.view * (thing.model * laid.point);
  var n = frame.view * (thing.model * laid.normal);
  var out: VsOut;
  out.by = vec4f(1.0);
  out.casts = p.xyz;
  let speed = length(thing.motion.xyz);
  // Only flat space has moving things, so `model` is a rotation and a place.
  if (SPECTRAL && speed > 0.0) {
    let turn = mat3x3f(thing.model[0].xyz, thing.model[1].xyz, thing.model[2].xyz);
    let ship = aboard(thing.model[3].xyz, thing.motion.xyz, laws());
    var at = Point(as_built(ship, turn * pos), vec3f(0.0));
    var tau = sets_out(ship, at.x);
    if (v.normal.w > 0.5) {
      let wheel = wheel_seen(ship, pos, v.root, thing.size.w, turn);
      at = wheel.at;
      tau = wheel.tau;
      let on = on_wheel(v.root + v.normal.xyz, v.root, wheel.angle, 0.0);
      n = vec4f(turn * (on.x - v.root), 0.0);
    }
    p = vec4f(thing.model[3].xyz + ashore(ship, at.x, tau), 1.0);
    // The sun, first for the thing as a whole and then for the part of it.
    let sun = received(frame.lamp.xyz, ship.v);
    let here = received(sun.xyz, at.w);
    out.by = vec4f(sent_shift(ship, at.x, at.w), sun.w * here.w,
      motion_past(n.xyz, composed(ship.v, at.w)));
    out.sun = here.xyz;
    if (SHADOWS) {
      out.casts = casts_at(ship, thing.model[3].xyz, at.x, sun.xyz, frame.lamp.xyz, shade.map.up.xyz);
    }
    out.moves = 1u;
  }
  let q = pass_info.sign * p;
  let chi = distance_from_camera(q, k) + pass_info.offset;
  out.clip = project_seen(q, chi * (1.0 - thing.size.z));
  out.p = p;
  out.n = n;
  out.uv = v.uv;
  out.chi = chi;
  out.layer = v.surface.x;
  out.color = mix(vec3f(1.0), thing.tint.rgb, surface.z) * surface.y * thing.tint.w;
  return out;
}

// How much of the sun falls on a surface: the cosine of the angle at which it comes in, unless
// something stands in between. Leaves let light through, so both their sides get it.
fn sun_on(in: VsOut, n: vec3f, sun: vec3f, leaf: bool) -> f32 {
  let facing = dot(n, sun);
  let strength = select(facing, abs(facing), leaf || !SHADOWS);
  if (strength <= 0.0) {
    return 0.0;
  }
  return strength * in_sun(in.p.xyz, in.casts, n);
}

fn picture(in: VsOut, texel: vec3f, leaf: bool) -> vec3f {
  look_at_pixel(in.clip);
  let p = to_model(in.p, curvature());
  let n = unit_normal(p, in.n);
  let other = beyond[in.layer];
  let paint = texel * in.color;
  if (SPECTRAL && in.moves == 1u && other.w < 0.5) {
    let fill = fill_light(p, n) + frame.light.w;
    let sun = frame.lamp_color.rgb * sun_on(in, n.xyz, in.sun, leaf);
    let around = to_linear(paint * fill);
    let lamp = to_linear(paint * (fill + sun)) - around;
    let by = Shifts(in.by.x, in.by.y, in.by.zw);
    return arriving_moving(paint, around, lamp, other.xyz, by, in.p, in.chi);
  }
  if (SHADOWS) {
    let fill = fill_light(p, n) + frame.light.w;
    let sun = frame.lamp_color.rgb * sun_on(in, n.xyz, frame.lamp.xyz, leaf);
    from_sky = pow(fill / (fill + sun.g), 2.2);
    return arriving_from(paint * (fill + sun), other.xyz, in.p, in.chi);
  }
  let light = fill_light(p, n) + lamp_light(p, n, leaf) + frame.light.w;
  return arriving_from(paint * light, other.xyz, in.p, in.chi);
}

// For things whose pictures have no holes. Without `discard` and alpha to coverage the GPU knows
// what is hidden before it runs this, and shades every pixel once instead of once per layer.
@fragment
fn fs_opaque(in: VsOut) -> @location(0) vec4f {
  let texel = textureSample(materials, materials_sampler, in.uv, in.layer);
  return vec4f(picture(in, texel.rgb, false), 1.0);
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
  return vec4f(picture(in, texel.rgb, true), cover);
}
