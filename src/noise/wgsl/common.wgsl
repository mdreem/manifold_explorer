// The noisy space of src/noise/field.ts, where it is explained.

struct Level {
  // The way from a place to one in the tile, as three rows: a turn times a scale, and a shift.
  x: vec4f,
  y: vec4f,
  z: vec4f,
};

struct Params {
  cam: vec4f,       // the camera's place, and e^(−Φ) there
  // Camera tetrad as (x, y, z; t) for someone at rest at that place (src/math/boost.ts).
  e0: vec4f,        // 4-velocity
  e1: vec4f,        // right
  e2: vec4f,        // up
  e3: vec4f,        // back
  proj: vec4f,      // fx, fy, pixel angle (rad), step length
  strength: vec4f,  // Φ of each level (root mean square), and how many levels there are
  behind: vec4f,    // what is behind the ball (1: a planet, 2: a wall), its distance from the ball's middle, its size
  look: vec4f,      // colour shifts on (1/0), whole change in brightness (1/0), exposure, a grid as the sky (1/0)
  more: vec4f,      // the picture's width and height in pixels, a ray of its own for every pixel (1/0), how coarse
  levels: array<Level, 2>,
};

@group(0) @binding(0) var<uniform> P: Params;

// Slope and value of the noise.
@group(0) @binding(10) var tile: texture_3d<f32>;
@group(0) @binding(11) var tile_sampler: sampler;

// As in src/noise/field.ts.
const BALL = 10.0;
const FULL = 0.5;

// ∇Φ, and in w Φ itself, inside the ball.
fn potential_at(x: vec3f) -> vec4f {
  let q = clamp((1.0 - dot(x, x) / (BALL * BALL)) / FULL, 0.0, 1.0);
  let share = q * q * (3.0 - 2.0 * q);
  let change = -6.0 * q * (1.0 - q) / (FULL * BALL * BALL);
  var slope = vec3f(0.0);
  var value = 0.0;
  let count = i32(P.strength.w);
  for (var i = 0; i < count; i++) {
    let l = P.levels[i];
    let place = vec4f(x, 1.0);
    let n = P.strength[i] * textureSampleLevel(tile, tile_sampler, vec3f(dot(l.x, place), dot(l.y, place), dot(l.z, place)), 0.0);
    slope += n.x * l.x.xyz + n.y * l.y.xyz + n.z * l.z.xyz;
    value += n.w;
  }
  return vec4f(share * slope + 2.0 * change * value * x, share * value);
}
