// Things that move evenly at the velocity v (units of c, camera axes). An observer sees every
// point of them where it was when its light set out; see src/relativity/worldline.ts.

// Where the point p is seen, on a thing that is drawn as it was when the light left its origin o:
// the light of points further away left earlier, when the thing had not come as far.
fn retarded(p: vec3f, o: vec3f, v: vec3f) -> vec3f {
  let vv = dot(v, v);
  if (vv == 0.0) {
    return p;
  }
  let since = length(o);
  let now = p + v * since;
  let a = 1.0 - vv;
  let b = dot(now, v);
  let ago = (sqrt(b * b + a * dot(now, now)) - b) / a;
  return now - v * ago;
}

// Doppler factor of light sent from p to a camera at rest at the origin.
fn sent_shift(p: vec3f, v: vec3f) -> f32 {
  return sqrt(1.0 - dot(v, v)) / (1.0 + dot(v, p) / max(length(p), 1e-6));
}
