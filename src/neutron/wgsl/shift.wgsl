// How the frequency of light changes on its way. Far from the star, light seen along q by someone held in
// place at the camera has the frequency |q| · (rate of clocks there). It keeps this number on its way.

fn far_frequency(q: vec3f) -> f32 {
  return length(q) * clock_rate(P.cam.w);
}

// Seen against sent frequency for light from the ground at the outward direction d, which turns with
// the star. L is the light's angular momentum about the axis, another number that it keeps.
fn ground_shift(q: vec3f, d: vec3f) -> f32 {
  let across = P.star.x * P.star.y * length(d.xy);
  // The light travels against q.
  let L = -(P.cam.x * q.y - P.cam.y * q.x);
  let sent = (far_frequency(q) - P.star.y * L) / sqrt(P.star.w * P.star.w - across * across);
  return 1.0 / max(sent, 1e-6);
}
