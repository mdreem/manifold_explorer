// The wormhole of src/wormhole/geometry.ts. Every ray from the camera stays in the plane of
// the centre, the camera and its direction, and where it ends depends only on the angle α it
// starts at to the radial direction. So instead of tracing each pixel, `build` traces one ray
// per entry of a lookup table over α (a compute pass each frame), and `fs` rotates each pixel's
// table entry into place: the cost no longer depends on the resolution.

struct Params {
  cam: vec4f,    // n (direction of increasing ℓ in the picture), ℓ
  // Camera tetrad as (picture x, y, z; t). There is no potential, so the frame at rest is
  // (0, 0, 0, 1) and the ship's axes; a boost (src/math/boost.ts) mixes in time.
  e0: vec4f,     // 4-velocity
  e1: vec4f,     // right
  e2: vec4f,     // up
  e3: vec4f,     // back
  proj: vec4f,   // fx, fy, pixel angle (rad), time
  shape: vec4f,  // kind (0 Ellis, 1 Dneg), ρ, a, M
  trace: vec4f,  // step scale, max steps, escape distance, table size
  look: vec4f,   // sky (0 stars, 1 grid), exposure, ℓ of the object's centre, Doppler on (1/0)
  obj: vec4f,    // the object's direction m (picture), its radius (0: no object)
};

@group(0) @binding(0) var<uniform> P: Params;

const PI = 3.14159265;
// Where the object's air ends, in units of its radius.
const AIR_TOP = 1.025;

// r(ℓ) and dr/dℓ.
fn radius(l: f32) -> vec2f {
  let rho = P.shape.y;
  if (P.shape.x < 0.5) {
    let r = sqrt(rho * rho + l * l);
    return vec2f(r, l / r);
  }
  let al = abs(l);
  if (al <= P.shape.z) {
    return vec2f(rho, 0.0);
  }
  let m = max(P.shape.w, 1e-4);
  let x = 2.0 * (al - P.shape.z) / (PI * m);
  let r = rho + m * (x * atan(x) - 0.5 * log(1.0 + x * x));
  return vec2f(r, sign(l) * (2.0 / PI) * atan(x));
}

// (dℓ, dφ, dα)/ds.
fn deriv(y: vec3f) -> vec3f {
  let r = radius(y.x);
  let sa = sin(y.z);
  return vec3f(cos(y.z), sa / r.x, -r.y * sa / r.x);
}


// Near the object's shell ℓ = ℓ_obj, each plane through the centre is close to the cone that
// touches it there: r grows at a constant rate k = |r′| with the distance from the throat.
// Unrolled, that cone is flat: angles about its apex are k φ, distances from it r / k, and rays
// are straight lines. Returns k and the shell's distance from the apex.
fn cone() -> vec2f {
  let r = radius(P.look.z);
  let k = max(abs(r.y), 0.05);
  return vec2f(k, r.x / k);
}
