// Light in Gödel's universe, as in src/godel/geometry.ts, where the equations are explained. The camera is
// at the middle of its own coordinates. A ray is a formula in the angle h, which grows by π for every
// time that light goes round, so nothing here is followed in steps.

struct Body {
  at: vec4f,    // x, y, height of the feet above the camera, heading
  time: vec4f,  // stands there from … to (metres of light travel, 0 is now), clock at 0 (s), who (−1: nobody)
};

struct Params {
  cam: vec4f,    // the camera's place in the garden and its height; R
  // Camera tetrad as (x, y, z; t) for someone at rest with the matter (src/math/boost.ts).
  e0: vec4f,     // 4-velocity
  e1: vec4f,     // right
  e2: vec4f,     // up
  e3: vec4f,     // back
  proj: vec4f,   // fx, fy, pixel angle (rad), metres that light covers in a second
  look: vec4f,   // colour shifts on (1/0), whole change in brightness (1) or toned down (0), exposure, brightness
  scene: vec4f,  // floor (0 none, 1 stone and glass, 2 stone), lanterns, stars, parts of the way
  earth: vec4f,  // x, y, height above the camera, radius (0: none)
  more: vec4f,   // turn of the Earth, who travels (−1: nobody), axis of the lanterns
  bodies: array<Body, 3>,
};

@group(0) @binding(0) var<uniform> P: Params;

const PI = 3.14159265;
const TURN = 6.2831853;
const ROOT2 = 1.41421356;

struct Ray {
  m: vec2f,  // d_xy / w
  s: f32,    // d_z
  w: f32,    // √(1 + d_z²)
  C: f32,    // √2 / w
};

fn ray_towards(d: vec3f) -> Ray {
  let w = sqrt(1.0 + d.z * d.z);
  return Ray(d.xy / w, d.z, w, ROOT2 / w);
}

fn times(a: vec2f, b: vec2f) -> vec2f {
  return vec2f(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x);
}

fn bar(a: vec2f) -> vec2f {
  return vec2f(a.x, -a.y);
}

// How far light has come, for the angle h, and the other way round.
fn length_at(r: Ray, h: f32) -> f32 {
  return P.cam.w * h / r.w;
}

fn angle_at(r: Ray, length: f32) -> f32 {
  return r.w * length / P.cam.w;
}

// d_z, but never so level that it could not be divided by.
fn steep(r: Ray) -> f32 {
  return select(-1.0, 1.0, r.s >= 0.0) * max(abs(r.s), 1e-6);
}

// How long ago light was there, by the clock at the camera.
fn ago(r: Ray, h: f32) -> f32 {
  let turns = round(h / PI);
  let rest = h - PI * turns;
  // atan(C tan h) on the branch of h. Near odd multiples of π/2 both angles jump together.
  let unrolled = atan2(r.C * sin(rest), cos(rest)) + PI * turns;
  return P.cam.w * (ROOT2 * unrolled - h / r.w);
}

// A place on the ray, for someone at rest at q (in the camera's coordinates).
struct Near {
  at: vec2f,    // metres from them, in their own axes
  later: f32,   // how much later it is there by their clock than by the camera's (metres)
};

fn near(r: Ray, q: vec2f, h: f32) -> Near {
  let R = P.cam.w;
  let c = cos(h);
  let s = sin(h);
  let u = vec2f(c, -r.C * s);
  let v = r.m * (R * s);  // R v
  let ub = sqrt(1.0 + dot(q, q) / (R * R));
  let u1 = ub * u - times(q, bar(v)) / (R * R);
  let v1 = ub * v - times(q, bar(u));
  let turn = u1 / length(u1);
  // The phase of u1 against that of u.
  let z = times(u1, bar(u));
  return Near(times(v1, turn), ROOT2 * R * atan2(z.y, z.x));
}

// Between which angles a ray is less than `wide` from someone at q, on its first round (or the end of it).
// Each further round adds π to both. With X = R tan h this is a straight line that passes a disc.
// Returns (1, −1) for never.
fn close_to(r: Ray, q: vec2f, wide: f32) -> vec2f {
  let R = P.cam.w;
  let vb = q / R;
  let slope = sqrt(1.0 + dot(vb, vb)) * r.m + r.C * vec2f(vb.y, -vb.x);
  let k = wide * wide / (R * R);
  let a = dot(slope, slope) - k;
  let b = dot(slope, q);
  let side = slope.x * q.y - slope.y * q.x;
  let root = wide * wide * dot(slope, slope) - side * side + k * (dot(q, q) - wide * wide);
  if (root <= 0.0 && a < 0.0) {
    // A steep ray goes round in a circle so narrow that it never leaves the disc.
    return vec2f(-0.5 * PI, 0.5 * PI);
  }
  if (root <= 0.0 || a == 0.0) {
    return vec2f(1.0, -1.0);
  }
  let x0 = (b - sqrt(root)) / a;
  let x1 = (b + sqrt(root)) / a;
  if (a > 0.0) {
    return vec2f(atan(x0 / R), atan(x1 / R));
  }
  // The disc reaches round the furthest point of the ray, where X jumps from ∞ to −∞.
  return vec2f(atan(x0 / R), atan(x1 / R) + PI);
}

// The place in the garden.
fn in_garden(r: Ray, h: f32) -> vec2f {
  return near(r, -P.cam.xy, h).at;
}

// The first thing that a ray meets.
const NOTHING = 0;
const EARTH = 1;
const LANTERN = 2;
const PERSON = 3;
const CLOCK = 4;

struct Hit {
  h: f32,
  what: i32,
  at: vec3f,      // normal, or the place on a clock's face
  uv: vec2f,
  id: f32,        // which lantern, whose picture, or the time on the clock
  shift: f32,     // frequency here over frequency there, from its own motion
};

var<private> hit: Hit;
