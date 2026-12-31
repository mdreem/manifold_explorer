#include "curved/scene"

struct Instance {
  model: mat4x4f,  // object -> world, an SO(4) matrix
  color: vec4f,    // rgb, material: 0 lit, 1 emissive, 2 lit with grid lines,
                   // 3 a lamp of one colour: wavelength in nm and power instead of r and g,
                   // 4 a glowing lamp: temperature, power, and the temperature with that power
};

@group(1) @binding(0) var<storage, read> instances: array<Instance>;

struct VsIn {
  @location(0) pos: vec4f,
  @location(1) normal: vec4f,
  @location(2) uv: vec2f,
};

struct VsOut {
  @builtin(position) clip: vec4f,
  @location(0) p: vec4f,
  @location(1) n: vec4f,
  @location(2) uv: vec2f,
  @location(3) @interpolate(flat) color: vec4f,
  @location(4) chi: f32,
};

@vertex
fn vs(v: VsIn, @builtin(instance_index) ii: u32) -> VsOut {
  let inst = instances[ii];
  let p = frame.view * (inst.model * v.pos);
  let n = frame.view * (inst.model * v.normal);
  let q = pass_info.sign * p;
  let chi = distance_from_camera(q, curvature()) + pass_info.offset;
  var out: VsOut;
  out.clip = project_seen(q, chi);
  out.p = p;
  out.n = n;
  out.uv = v.uv;
  out.color = inst.color;
  out.chi = chi;
  return out;
}

fn grid_lines(uv: vec2f) -> f32 {
  let g = abs(fract(uv * vec2f(48.0, 48.0) - 0.5) - 0.5) / fwidth(uv * 48.0);
  return 1.0 - clamp(min(g.x, g.y), 0.0, 1.0);
}

@fragment
fn fs(in: VsOut) -> @location(0) vec4f {
  look_at_pixel(in.clip);
  let p = to_model(in.p, curvature());
  let n = unit_normal(p, in.n);
  let material = in.color.a;
  var rgb = in.color.rgb;
  // Derivatives (fwidth) must run in uniform control flow, so compute this before branching.
  let grid = grid_lines(in.uv);

  if (material > 3.5) {
    return vec4f(glow_picture(rgb.r, rgb.g, rgb.b, in.p, in.chi), 1.0);
  }
  if (material > 2.5) {
    return vec4f(lamp_picture(rgb.r, rgb.g, in.p, in.chi), 1.0);
  }
  if (material < 0.5 || material > 1.5) {
    if (material > 1.5) {
      rgb = mix(rgb, vec3f(1.0), 0.6 * grid);
    }
    rgb = rgb * surface_light(p, n);
  } else {
    rgb = rgb * 1.6;
  }

  return vec4f(arriving(rgb, in.p, in.chi), 1.0);
}
