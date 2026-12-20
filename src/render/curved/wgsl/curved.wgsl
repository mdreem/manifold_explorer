#include "curved/project"

struct Frame {
  view: mat4x4f,     // world -> camera, an SO(4) matrix
  proj: vec4f,       // fx, fy, radius R, time
  fog: vec4f,        // rgb, density per unit length
  lamp: vec4f,       // lamp position in camera coordinates
  lamp_color: vec4f, // rgb · power, w = 1 point lamp, 2 lamp at infinity (E³, H³)
  light: vec4f,      // headlight, ambient, lamp falloff floor, unused
  geom: vec4f,       // curvature K (+1, 0, −1), depth per unit distance, unused, unused
};

struct PassInfo {
  sign: f32,   // +1 direct, −1 antipodal
  offset: f32, // 0 direct, π antipodal
  _pad0: f32,
  _pad1: f32,
};

struct Instance {
  model: mat4x4f,  // object -> world, an SO(4) matrix
  color: vec4f,    // rgb, material: 0 lit, 1 emissive, 2 lit with grid lines
};

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<uniform> pass_info: PassInfo;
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
  let chi = distance_from_camera(q, frame.geom.x) + pass_info.offset;
  var out: VsOut;
  out.clip = project(q, frame.proj.x, frame.proj.y, chi * frame.geom.y);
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
  let k = frame.geom.x;
  let p = to_model(in.p, k);
  // Project the normal onto the tangent space at p (in E³ it already lies there).
  let n0 = in.n - k * gdot(in.n, p, k) * p;
  let n = n0 / sqrt(max(gdot(n0, n0, k), 1e-12));
  let material = in.color.a;
  var rgb = in.color.rgb;
  // Derivatives (fwidth) must run in uniform control flow, so compute this before branching.
  let grid = grid_lines(in.uv);

  if (material < 0.5 || material > 1.5) {
    // Headlight: light arrives from the camera along the geodesic through p. The tangent at p
    // pointing to the camera (0,0,0,1) is e_w − p_w·p. Both arcs carry light, hence abs().
    // The same formula holds in all three models: it is e_w projected onto the tangent space.
    let to_cam = vec4f(0.0, 0.0, 0.0, 1.0) - p.w * p;
    let head = abs(gdot(n, to_cam, k)) / sqrt(max(gdot(to_cam, to_cam, k), 1e-10));
    var light = frame.light.y + frame.light.x * head;
    var lamp_rgb = vec3f(0.0);
    if (frame.lamp_color.w > 0.5) {
      // A point lamp: its light spreads over spheres of area 4πR²·sin_K²(d), so irradiance
      // falls off as 1/sin²(d) in S³ (refocusing at the lamp's antipode), 1/d² in E³ and
      // 1/sinh²(d) in H³ (exponentially fast).
      let l = frame.lamp;
      var t: vec4f;
      var s2: f32;
      if (k > 0.5) {
        let c = clamp(dot(p, l), -1.0, 1.0);
        t = l - c * p;
        s2 = 1.0 - c * c;
      } else if (k < -0.5) {
        if (frame.lamp_color.w > 1.5) {
          // A lamp at an ideal point (l null): uniform on its horospheres, brighter towards it.
          let c = -gdot(p, l, k);
          t = l - c * p;
          s2 = c * c;
        } else {
          let c = max(-gdot(p, l, k), 1.0);
          t = l - c * p;
          s2 = c * c - 1.0;
        }
      } else if (frame.lamp_color.w > 1.5) {
        // A lamp at infinity in E³: parallel light along l.xyz.
        t = vec4f(l.xyz, 0.0);
        s2 = 1.0;
      } else {
        t = l / l.w - p;
        s2 = dot(t.xyz, t.xyz);
      }
      s2 = max(s2, frame.light.z);
      let lambert = abs(gdot(n, t, k)) / sqrt(max(gdot(t, t, k), 1e-10));
      lamp_rgb = frame.lamp_color.rgb * lambert / s2;
    }
    if (material > 1.5) {
      rgb = mix(rgb, vec3f(1.0), 0.6 * grid);
    }
    rgb = rgb * (light + lamp_rgb);
  } else {
    rgb = rgb * 1.6;
  }

  let fog = exp(-frame.fog.w * in.chi * frame.proj.z);
  return vec4f(mix(frame.fog.rgb, rgb, fog), 1.0);
}
