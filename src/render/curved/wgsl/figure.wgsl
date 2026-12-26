struct Figure {
  model: mat4x4f, // object -> world, an isometry of the space
  clip: vec4f,    // walk time and standing time in frames, weight of the walk, brightness
  motion: vec4f,  // velocity in units of c, in camera axes, and frames of the walk per metre of
                  // light travel on the figure's own clock; only flat space has moving things
};

struct Clip {
  bones: u32,
  walk_frames: u32,
  idle_frames: u32,
};

@group(1) @binding(0) var<storage, read> palette: array<mat3x4f>; // rows, frame-major
@group(1) @binding(1) var<uniform> clip: Clip;
@group(2) @binding(0) var<storage, read> figures: array<Figure>;

struct VsIn {
  @location(0) pos: vec3f,
  @location(1) normal: vec4f,
  @location(2) uv: vec2f,
  @location(3) joints: vec4u,
  @location(4) weights: vec4f,
};

fn skin(frame_index: u32, joints: vec4u, weights: vec4f) -> mat3x4f {
  let base = frame_index * clip.bones;
  return palette[base + joints.x] * weights.x + palette[base + joints.y] * weights.y +
    palette[base + joints.z] * weights.z + palette[base + joints.w] * weights.w;
}

// A pose, and how it changes per frame.
struct Pose {
  m: mat3x4f,
  change: mat3x4f,
};

// The clip of `frames` frames starting at `first`, at time t, between its two nearest frames.
fn play(first: u32, frames: u32, t: f32, joints: vec4u, weights: vec4f) -> Pose {
  let f0 = u32(t) % frames;
  let f1 = (f0 + 1u) % frames;
  let a = fract(t);
  let from_ = skin(first + f0, joints, weights);
  let to = skin(first + f1, joints, weights);
  return Pose(from_ * (1.0 - a) + to * a, to - from_);
}
