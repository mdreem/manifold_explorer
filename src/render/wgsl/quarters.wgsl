const DEGREE = 0.01745329;

// How much of a pixel that spans `wide` a line at every multiple of `every` covers. Lines are `thick`.
fn lines(at: f32, every: f32, thick: f32, wide: f32) -> f32 {
  let off = abs(at - every * round(at / every));
  let w = max(wide, 1e-6);
  let part = clamp((0.5 * (thick + w) - off) / w, 0.0, 1.0) * min(thick / w, 1.0);
  // Too fine to tell apart: their mean.
  return mix(part, thick / every, smoothstep(0.3, 1.0, w / every));
}

// A sky to measure by: a colour for each quarter of what is ahead at the start (+y), darker for what is
// behind, with lines every 15 degrees.
fn quarters(d: vec3f, dx: vec3f, dy: vec3f) -> vec3f {
  let upper = select(vec3f(0.05, 0.35, 0.16), vec3f(0.06, 0.2, 0.5), d.x < 0.0);
  let lower = select(vec3f(0.42, 0.3, 0.03), vec3f(0.42, 0.07, 0.07), d.x < 0.0);
  let base = select(lower, upper, d.z > 0.0) * select(0.35, 1.0, d.y > 0.0);
  let out = max(length(d.xy), 1e-4);
  let size = length(vec2f(length(dx), length(dy))) * 0.7;
  let height = lines(asin(clamp(d.z, -1.0, 1.0)), 15.0 * DEGREE, 0.5 * DEGREE, size);
  // Lines of longitude keep their width up to the poles.
  let around = lines(atan2(d.x, d.y), 15.0 * DEGREE, 0.5 * DEGREE / out, size / out);
  return mix(base, vec3f(0.75), 0.8 * max(height, around));
}
