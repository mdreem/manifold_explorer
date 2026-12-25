#include "curved/scene"
#include "curved/lay"

// Skinned, textured figures. The walk (and for some, a standing clip after it) is baked into one matrix per frame and bone, so
// the vertex shader does all the animation: a figure is one instance with a clip time.
// The figure bends in its own flat space (metres), and only then is it laid into the curved
// one: the skinned point x goes to exp(x / R) at the instance's origin.

struct Figure {
  model: mat4x4f, // object -> world, an isometry of the space
  clip: vec4f,    // walk time and standing time in frames, weight of the walk, brightness
  motion: vec4f,  // velocity in units of c, in camera axes; only flat space has moving things
};

struct Clip {
  bones: u32,
  walk_frames: u32,
  idle_frames: u32,
};

@group(1) @binding(0) var<storage, read> palette: array<mat3x4f>; // rows, frame-major
@group(1) @binding(1) var<uniform> clip: Clip;
@group(1) @binding(2) var atlas: texture_2d<f32>;
@group(1) @binding(3) var atlas_sampler: sampler;
@group(2) @binding(0) var<storage, read> figures: array<Figure>;

struct VsIn {
  @location(0) pos: vec3f,
  @location(1) normal: vec4f,
  @location(2) uv: vec2f,
  @location(3) joints: vec4u,
  @location(4) weights: vec4f,
};

struct VsOut {
  @builtin(position) clip: vec4f,
  @location(0) p: vec4f,
  @location(1) n: vec4f,
  @location(2) uv: vec2f,
  @location(3) chi: f32,
  @location(4) @interpolate(flat) brightness: f32,
  @location(5) sent: f32,
};

fn skin(frame_index: u32, joints: vec4u, weights: vec4f) -> mat3x4f {
  let base = frame_index * clip.bones;
  return palette[base + joints.x] * weights.x + palette[base + joints.y] * weights.y +
    palette[base + joints.z] * weights.z + palette[base + joints.w] * weights.w;
}

// The clip of `frames` frames starting at `first`, at time t, between its two nearest frames.
fn play(first: u32, frames: u32, t: f32, joints: vec4u, weights: vec4f) -> mat3x4f {
  let f0 = u32(t) % frames;
  let f1 = (f0 + 1u) % frames;
  let a = fract(t);
  return skin(first + f0, joints, weights) * (1.0 - a) + skin(first + f1, joints, weights) * a;
}

// Dyes and skin let much of the near infrared come back.
const CLOTH_BEYOND = vec2f(2.5, 0.5);

@vertex
fn vs(v: VsIn, @builtin(instance_index) ii: u32) -> VsOut {
  let figure = figures[ii];
  let k = frame.geom.x;
  var m = play(0u, clip.walk_frames, figure.clip.x, v.joints, v.weights);
  let walk = figure.clip.z;
  if (walk < 1.0 && clip.idle_frames > 0u) {
    let idle = play(clip.walk_frames, clip.idle_frames, figure.clip.y, v.joints, v.weights);
    m = idle * (1.0 - walk) + m * walk;
  }
  // The matrices are stored by rows, so the vector goes on the left.
  let x = vec4f(v.pos, 1.0) * m / frame.proj.z;
  let n = normalize(vec4f(v.normal.xyz, 0.0) * m);

  let laid = lay(x, n, k);

  let at_rest = frame.view * (figure.model * laid.point);
  let origin = frame.view * figure.model[3];
  let p = vec4f(retarded(at_rest.xyz, origin.xyz, figure.motion.xyz), at_rest.w);
  let q = pass_info.sign * p;
  let chi = distance_from_camera(q, k) + pass_info.offset;
  var out: VsOut;
  out.clip = project_seen(q, chi);
  out.p = p;
  out.sent = sent_shift(p.xyz, figure.motion.xyz);
  out.n = frame.view * (figure.model * laid.normal);
  out.uv = v.uv;
  out.chi = chi;
  out.brightness = figure.clip.w;
  return out;
}

@fragment
fn fs(in: VsOut) -> @location(0) vec4f {
  let texel = textureSample(atlas, atlas_sampler, in.uv);
  let p = to_model(in.p, frame.geom.x);
  let light = surface_light(p, unit_normal(p, in.n)) + frame.light.w;
  let rgb = texel.rgb * light * in.brightness;
  // Hair and lashes fade out through alpha to coverage: alpha becomes covered samples.
  return vec4f(arriving_from(rgb, CLOTH_BEYOND, in.sent, in.p, in.chi), texel.a);
}
