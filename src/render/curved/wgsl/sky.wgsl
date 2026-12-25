#include "curved/scene"

// The background behind everything, for a moving observer: the haze it is made of is at rest, so
// it is bluer ahead and redder behind like everything else.

struct SkyOut {
  @builtin(position) clip: vec4f,
  @location(0) ndc: vec2f,
};

@vertex
fn vs_sky(@builtin(vertex_index) i: u32) -> SkyOut {
  let xy = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
  return SkyOut(vec4f(xy, 1.0, 1.0), xy);
}

@fragment
fn fs_sky(in: SkyOut) -> @location(0) vec4f {
  // Here the direction is known as the observer sees it, where the shift is 1 / (γ − γβ·d').
  let d = normalize(vec3f(in.ndc / frame.proj.xy, -1.0));
  let g = 1.0 / (frame.boost.w - dot(frame.boost.xyz, d));
  return vec4f(shift_display(frame.fog.rgb, g), 1.0);
}
