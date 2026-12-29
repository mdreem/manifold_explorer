// Puts a picture that was drawn smaller on the whole screen.
@group(0) @binding(0) var small: texture_2d<f32>;
@group(0) @binding(1) var between: sampler;

struct Corner {
  @builtin(position) clip: vec4f,
  @location(0) uv: vec2f,
};

@vertex
fn vs(@builtin(vertex_index) i: u32) -> Corner {
  let uv = vec2f(f32(i & 1u), f32(i >> 1u)) * 2.0;
  return Corner(vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0.0, 1.0), uv);
}

@fragment
fn fs(in: Corner) -> @location(0) vec4f {
  return textureSampleLevel(small, between, in.uv, 0.0);
}
