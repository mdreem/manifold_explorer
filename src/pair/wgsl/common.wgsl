// The two holes of src/pair/geometry.ts, where the equations are explained.

struct Params {
  cam: vec4f,    // the camera's place, and U there
  // Camera tetrad as (x, y, z; t) for someone at rest at that place (src/math/boost.ts).
  e0: vec4f,     // 4-velocity
  e1: vec4f,     // right
  e2: vec4f,     // up
  e3: vec4f,     // back
  proj: vec4f,   // fx, fy, pixel angle (rad), step scale
  first: vec4f,  // the first hole's place and mass
  second: vec4f, // the second one's (mass 0: there is only one)
  reach: vec4f,  // the trap radius of each hole, the distance that counts as far out, both masses together
  look: vec4f,   // colour shifts on (1/0), whole change in brightness (1/0), exposure,
                 // 1 for a grid as the sky, plus 2 to paint the shadows
  more: vec4f,   // the picture's width and height in pixels, a ray of its own for every pixel (1/0), how coarse
};

@group(0) @binding(0) var<uniform> P: Params;

// U in w, and its gradient. With 1/sqrt, because some drivers have a rough inverseSqrt, which shows as ragged
// edges in zoomed pictures.
fn potential(x: vec3f) -> vec4f {
  let a = x - P.first.xyz;
  let b = x - P.second.xyz;
  let ra = 1.0 / sqrt(max(dot(a, a), 1e-12));
  let rb = 1.0 / sqrt(max(dot(b, b), 1e-12));
  let ua = P.first.w * ra;
  let ub = P.second.w * rb;
  return vec4f(-ua * ra * ra * a - ub * rb * rb * b, 1.0 + ua + ub);
}

// ½ ∇U⁴: what bends light.
fn pull_of(u: vec4f) -> vec3f {
  return 2.0 * u.w * u.w * u.w * u.xyz;
}
