// Projective models of the three constant-curvature spaces, after J. Weeks, "Real-time
// rendering in curved spaces". A point is a vector q ∈ R⁴ in camera coordinates; the camera
// sits at (0,0,0,1) and looks down −z.
//   K = +1  S³: the unit sphere x² + y² + z² + w² = 1, isometries are SO(4) matrices.
//   K =  0  E³: the affine points (x, y, z, 1), isometries are rigid affine maps.
//   K = −1  H³: the hyperboloid x² + y² + z² − w² = −1, isometries are SO(3,1) matrices.
// In all three the screen position of q is (x/−z, y/−z), linear in q: geodesics become straight
// lines (gnomonic model for S³, the Klein model for H³), so geodesic triangles rasterize as
// ordinary flat triangles, and the GPU's perspective divide does the projection with w = −z.
//
// In S³ every point is seen twice: along the short arc (distance χ) and along the long arc the
// other way round (2π − χ). The direct pass draws q, the antipodal pass draws −q with
// `offset` = π, which yields exactly those far images. Depth is the geodesic distance along the
// ray times `depth_scale`, so both passes share one depth buffer.

/** The bilinear form of the model: Euclidean for S³, Lorentzian for H³, spatial for E³. */
fn gdot(a: vec4f, b: vec4f, k: f32) -> f32 {
  return dot(a.xyz, b.xyz) + k * a.w * b.w;
}

// cosh χ in H³ from which on 32 bits are too few for differences of squares of coordinates (χ ≈ 6.4).
const FAR_OUT = 300.0;

/** Geodesic distance from the camera, in units of the curvature radius. */
fn distance_from_camera(q: vec4f, k: f32) -> f32 {
  let r = length(q.xyz);
  if (k > 0.5) {
    return atan2(r, q.w);
  }
  if (k < -0.5) {
    // The logarithm of cosh χ + sinh χ. As atanh(r / w) it would end at χ = 8.3, where r / w is 1
    // to 32 bits.
    return log(max(q.w + r, 1.0));
  }
  return r / max(q.w, 1e-6);
}

/** Scales a point back onto the model (the interpolated q drifts off it). */
fn to_model(p: vec4f, k: f32) -> vec4f {
  if (k > 0.5) {
    return normalize(p);
  }
  if (k < -0.5) {
    // How far p is off the hyperboloid is a small difference of large squares, which far out is
    // nothing but rounding. Meshes are fine, so there it is better left alone; w follows from the
    // rest in any case.
    let size = select(1.0, sqrt(max(-gdot(p, p, k), 1.0)), p.w < FAR_OUT);
    let xyz = p.xyz / size;
    return vec4f(xyz, sqrt(1.0 + dot(xyz, xyz)));
  }
  return p / p.w;
}

fn project(q: vec4f, fx: f32, fy: f32, depth: f32) -> vec4f {
  let w = -q.z;
  return vec4f(fx * q.x, fy * q.y, clamp(depth, 0.0, 1.0) * w, w);
}
