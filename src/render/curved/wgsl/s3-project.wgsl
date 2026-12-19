// Projective (gnomonic) model of S³, after J. Weeks, "Real-time rendering in curved spaces".
// q is a point of S³ ⊂ R⁴ in camera coordinates: the camera sits at (0,0,0,1) and looks
// down −z. The screen position of q is (x/−z, y/−z), which is linear in q: great circles
// become straight lines, so geodesic triangles rasterize as ordinary flat triangles, and the
// GPU's perspective divide does the projection with w = −z.
//
// Every point is seen twice: along the short arc (distance χ) and along the long arc the
// other way round (2π − χ). The direct pass draws q, the antipodal pass draws −q with
// `offset` = π, which yields exactly those far images. Depth is the geodesic distance
// along the ray, so both passes share one depth buffer.
const TAU: f32 = 6.283185307179586;

fn s3_distance_from_camera(q: vec4f) -> f32 {
  return atan2(length(q.xyz), q.w);
}

fn s3_clip(q: vec4f, fx: f32, fy: f32, chi: f32) -> vec4f {
  let w = -q.z;
  return vec4f(fx * q.x, fy * q.y, clamp(chi / TAU, 0.0, 1.0) * w, w);
}
