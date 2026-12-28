// A neutron star and the space round it, as in src/neutron/star.ts, where the equations are explained.
// Lengths and times are in units of the star's mass, and its axis is z.

struct Params {
  cam: vec4f,     // the camera's place, and its distance r from the centre
  // Camera tetrad as (x, y, z; t) for someone who is held in place there.
  e0: vec4f,      // 4-velocity
  e1: vec4f,      // right
  e2: vec4f,      // up
  e3: vec4f,      // back
  proj: vec4f,    // fx, fy, pixel angle (rad), step scale
  star: vec4f,    // R, turn per unit of time, how far it has turned at the camera's time, rate of clocks at R
  look: vec4f,    // colour shifts on (1/0), light bent (1/0), exposure, paint (0 none, 1 grid, 2 the Earth)
  heat: vec4f,    // temperature of the ground and of the two spots (K), gain of the star's light
  spot1: vec4f,   // direction of a spot's middle on the star, and its angular radius
  spot2: vec4f,
  camera: vec4f,  // what the camera divides the frequencies of the star's light by
};

@group(0) @binding(0) var<uniform> P: Params;

const PI = 3.14159265;

// How fast a clock runs that is held at r.
fn clock_rate(r: f32) -> f32 {
  return sqrt(1.0 - 2.0 / r);
}
