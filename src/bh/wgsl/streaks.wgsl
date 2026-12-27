// ---- Streaks in the thin disc ----
// Clumps of gas that are born round and that the disc's turning pulls into trailing streaks. The model
// and the same code for the CPU are in src/bh/streaks.ts.

// Where a ray met the thin disc. Its colour is worked out in fs, once neighbouring pixels can be compared.
struct DiscSpot {
  // ln r, Kerr–Schild angle, and time against the camera's: of the pattern that the gas there carries.
  at: vec3f,
  t: f32,     // mean temperature, 0: the ray did not end on the disc
  by: f32,    // shift
  share: f32, // of the light: brightness and limb darkening
};
var<private> disc_spot: DiscSpot;

// As in src/bh/streaks.ts.
const STREAK_LAYERS: f32 = 3.0;
const STREAK_REPEAT: f32 = 65536.0;
const STREAK_SCALE: f32 = 11.8479813;
const STREAK_LIMIT: f32 = 2.442;

// "pcg3d" of Jarzynski & Olano 2020.
fn pcg3(n: vec3i) -> vec3f {
  var v = bitcast<vec3u>(n) * 1664525u + 1013904223u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v ^= v >> vec3u(16u);
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  return vec3f(v) / 4294967296.0;
}

// The field at a place and time (as in DiscSpot), and the share of its variance that pixels can show, with the
// changes dx and dy of `at` to the next pixels. Clumps smaller than a pixel would flicker, so they fade.
fn streak_field(at: vec3f, dx: vec3f, dy: vec3f) -> vec2f {
  let a = P.pos.w;
  let around = P.streaks.z;
  let size = 2.0 * PI_F / around;
  let power = exp(1.5 * at.x);
  let omega = 1.0 / (power + a);
  let shear = -1.5 * power * omega * omega; // dΩ / d ln r
  let x = at.x / size;
  var sum = 0.0;
  var all = 0.0;
  var shown = 0.0;
  for (var i = -1.0; i < 1.5; i += 1.0) {
    let ring = floor(x) + i;
    let orbit = 2.0 * PI_F * (exp(1.5 * (ring + 0.5) * size) + a);
    let births = round(STREAK_REPEAT * STREAK_LAYERS / orbit);
    let pause = STREAK_REPEAT / births;
    let beat = (P.streaks.x + at.z) / pause + pcg3(vec3i(i32(ring), 0, -1)).x;
    for (var layer = 0.0; layer < STREAK_LAYERS; layer += 1.0) {
      let born = floor(beat) - layer;
      let age = (beat - born) * pause;
      let y = (at.y - omega * age) / size;
      let px = vec2f(dx.x, dx.y - omega * dx.z - shear * age * dx.x) / size;
      let py = vec2f(dy.x, dy.y - omega * dy.z - shear * age * dy.x) / size;
      let clear_of_pixels = 1.0 / (1.0 + 4.0 * (dot(px, px) + dot(py, py)));
      let lived = (beat - born) / STREAK_LAYERS;
      let strength = lived * (1.0 - lived) * (1.0 - lived) * (1.0 - lived);
      all += strength * strength;
      shown += strength * strength * clear_of_pixels * clear_of_pixels;
      for (var k = -1.0; k < 1.5; k += 1.0) {
        let cell = floor(y) + k;
        let h = pcg3(vec3i(i32(ring), i32(cell - around * floor(cell / around)),
          i32(born - births * floor(born / births))));
        let off = vec2f(x - ring - h.x, y - cell - h.y);
        let q = max(1.0 - dot(off, off), 0.0);
        sum += (2.0 * h.z - 1.0) * strength * clear_of_pixels * q * q * q;
      }
    }
  }
  return vec2f(STREAK_LIMIT * tanh(sum * STREAK_SCALE), shown / all);
}

// The change of an angle, the short way round.
fn short_way(d: vec3f) -> vec3f {
  return vec3f(d.x, d.y - 2.0 * PI_F * round(d.y / (2.0 * PI_F)), d.z);
}

// The disc's light at disc_spot, with streaks; dx and dy are the changes of disc_spot.at to the next pixels.
fn streaky_light(dx: vec3f, dy: vec3f) -> vec3f {
  let field = streak_field(disc_spot.at, short_way(dx), short_way(dy));
  let t = disc_spot.t * exp(P.streaks.y * field.x - P.streaks.w * field.y);
  return bb(disc_spot.by * t) * evened(t, disc_spot.by) * disc_spot.share;
}
