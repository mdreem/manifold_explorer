struct Laid {
  point: vec4f,
  normal: vec4f,
};

// Lays a point x of a thing's own flat space (in units of the radius) with unit normal n into the
// space of curvature k: exp(x) at the origin, and the normal carried there by parallel transport.
fn lay(x: vec3f, n: vec3f, k: f32) -> Laid {
  let r = length(x);
  let u = x / max(r, 1e-9);
  var c = 1.0;
  var s = r;
  if (k > 0.5) {
    c = cos(r);
    s = sin(r);
  } else if (k < -0.5) {
    c = cosh(r);
    s = sinh(r);
  }
  let along = dot(n, u);
  return Laid(vec4f(s * u, c), vec4f(n + along * (c - 1.0) * u, -k * along * s));
}
