#include "curved/scene"
#include "curved/lay"

// Skinned, textured figures. The walk (and for some, a standing clip after it) is baked into one matrix per frame and bone, so
// the vertex shader does all the animation: a figure is one instance with a clip time.
// The figure bends in its own flat space (metres), and only then is it laid into the curved
// one: the skinned point x goes to exp(x / R) at the instance's origin.

#include "curved/figure"

@group(1) @binding(2) var atlas: texture_2d<f32>;
@group(1) @binding(3) var atlas_sampler: sampler;

struct VsOut {
  @builtin(position) clip: vec4f,
  @location(0) p: vec4f,
  @location(1) n: vec4f,
  @location(2) uv: vec2f,
  @location(3) chi: f32,
  @location(4) @interpolate(flat) brightness: f32,
  @location(5) by: vec4f,  // the Shifts of someone who walks
  @location(6) sun: vec3f, // where they get their sunlight from
  @location(7) @interpolate(flat) moves: u32,
  @location(8) casts: vec3f, // where they are in the shadow map of moving things
};

// Dyes and skin let much of the near infrared come back, and people are warmer than walls: 304 K.
const CLOTH_BEYOND = vec3f(2.5, 0.5, 1.03);

@vertex
fn vs(v: VsIn, @builtin(instance_index) ii: u32) -> VsOut {
  let figure = figures[ii];
  let k = curvature();
  var pose = play(0u, clip.walk_frames, figure.clip.x, v.joints, v.weights);
  var m = pose.m;
  let walk = figure.clip.z;
  if (walk < 1.0 && clip.idle_frames > 0u) {
    let idle = play(clip.walk_frames, clip.idle_frames, figure.clip.y, v.joints, v.weights).m;
    m = idle * (1.0 - walk) + m * walk;
  }
  // The matrices are stored by rows, so the vector goes on the left.
  let x = vec4f(v.pos, 1.0) * m / frame.proj.z;
  let laid = lay(x, normalize(vec4f(v.normal.xyz, 0.0) * m), k);
  var p = frame.view * (figure.model * laid.point);
  var n = frame.view * (figure.model * laid.normal);
  var out: VsOut;
  out.by = vec4f(1.0);
  out.casts = p.xyz;
  // Someone who walks: every part of them is seen at its own time, and so in a pose of its own.
  // One round is enough, since limbs swing slowly next to light.
  if (SPECTRAL && dot(figure.motion.xyz, figure.motion.xyz) > 0.0) {
    let turn = mat3x3f(figure.model[0].xyz, figure.model[1].xyz, figure.model[2].xyz);
    let ship = aboard(figure.model[3].xyz, figure.motion.xyz, laws());
    let rate = figure.motion.w;
    let frames = f32(clip.walk_frames);
    var at = as_built(ship, turn * (vec4f(v.pos, 1.0) * pose.m));
    var w = turn * (vec4f(v.pos, 1.0) * pose.change) * rate;
    let tau = sets_out_moving(ship, at, w, 0.0);
    let when = figure.clip.x + rate * tau;
    pose = play(0u, clip.walk_frames, when - frames * floor(when / frames), v.joints, v.weights);
    at = as_built(ship, turn * (vec4f(v.pos, 1.0) * pose.m));
    w = turn * (vec4f(v.pos, 1.0) * pose.change) * rate;
    p = vec4f(figure.model[3].xyz + ashore(ship, at, tau), 1.0);
    n = vec4f(turn * normalize(vec4f(v.normal.xyz, 0.0) * pose.m), 0.0);
    let sun = received(frame.lamp.xyz, ship.v);
    let here = received(sun.xyz, w);
    out.by = vec4f(sent_shift(ship, at, w), sun.w * here.w, motion_past(n.xyz, composed(ship.v, w)));
    out.sun = here.xyz;
    if (SHADOWS) {
      out.casts = casts_at(ship, figure.model[3].xyz, at, sun.xyz, frame.lamp.xyz, shade.map.up.xyz);
    }
    out.moves = 1u;
  }
  let q = pass_info.sign * p;
  let chi = distance_from_camera(q, k) + pass_info.offset;
  out.clip = project_seen(q, chi);
  out.p = p;
  out.n = n;
  out.uv = v.uv;
  out.chi = chi;
  out.brightness = figure.clip.w;
  return out;
}

@fragment
fn fs(in: VsOut) -> @location(0) vec4f {
  look_at_pixel(in.clip);
  let texel = textureSample(atlas, atlas_sampler, in.uv);
  let p = to_model(in.p, curvature());
  let n = unit_normal(p, in.n);
  let paint = texel.rgb * in.brightness;
  if (SPECTRAL && in.moves == 1u) {
    let fill = fill_light(p, n) + frame.light.w;
    var facing = abs(dot(n.xyz, in.sun));
    if (SHADOWS) {
      facing = max(dot(n.xyz, in.sun), 0.0);
      if (facing > 0.0) {
        facing *= in_sun(in.p.xyz, in.casts, n.xyz);
      }
    }
    let sun = frame.lamp_color.rgb * facing;
    let around = to_linear(paint * fill);
    let lamp = to_linear(paint * (fill + sun)) - around;
    let by = Shifts(in.by.x, in.by.y, in.by.zw);
    return vec4f(arriving_moving(paint, around, lamp, CLOTH_BEYOND, by, in.p, in.chi), texel.a);
  }
  let rgb = paint * (surface_light(p, n) + frame.light.w);
  // Hair and lashes fade out through alpha to coverage: alpha becomes covered samples.
  return vec4f(arriving_from(rgb, CLOTH_BEYOND, in.p, in.chi), texel.a);
}
