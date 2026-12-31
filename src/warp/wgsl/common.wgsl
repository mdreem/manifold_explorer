// The warp bubble of src/warp/geometry.ts, where the equations are explained. Positions X are in the
// bubble's frame, with x along its flight. How fast the bubble goes at which time is in motion-steady.wgsl
// or motion-arrival.wgsl: a shader includes one of the two.

struct Params {
  cam: vec4f,     // the camera's X, and how far along the track the bubble is
  // Camera tetrad as (x, y, z; t) for someone who drifts with space: their clock is (0, 0, 0, 1). A
  // camera that is held against the drift, or boosted, mixes in time (src/math/boost.ts).
  e0: vec4f,      // 4-velocity
  e1: vec4f,      // right
  e2: vec4f,      // up
  e3: vec4f,      // back
  proj: vec4f,    // fx, fy, pixel angle (rad), step scale
  bubble: vec4f,  // v, R, σ, the radius beyond which space is flat and at rest
  look: vec4f,    // colour shifts on (1/0), exposure, glow of the wall, brightness (fades between passes)
  scene: vec4f,   // size of the ship (0: none), the track's half-width (0: none), grid (1/0),
                  // whole change in brightness (1) or toned down (0)
  ship: vec4f,    // the ship's X
  // Only for a bubble that arrives (motion-arrival.wgsl):
  stop: vec4f,    // time since it stopped (before that negative), how long it brakes
  host: vec4f,    // the X of the ship that waits, and its size (0: none)
};

@group(0) @binding(0) var<uniform> P: Params;

// f, 1 − f and f′ at r. This runs several times per step, so cosh 2σr and its kin come from one exp.
fn profile(r: f32) -> vec3f {
  let s = P.bubble.z;
  let rim = exp(2.0 * s * P.bubble.y);
  let c = 0.5 * (rim + 1.0 / rim);
  let e = exp(s * r);
  let twice = e * e;
  let below = 1.0 / (0.5 * (twice + 1.0 / twice) + c);
  let f = (1.0 + c) * below;
  let sh = 0.5 * (e - 1.0 / e);
  return vec3f(f, 2.0 * sh * sh * below, -s * (twice - 1.0 / twice) * f * below);
}

// A ray followed back in time: its place, and q, which points to where the light came from and is
// as long as its frequency for someone who drifts with space.
struct Ray {
  at: vec3f,
  q: vec3f,
};

fn change(y: Ray, v: f32) -> Ray {
  let r = length(y.at);
  return change_in(y, r, profile(r), v);
}

// The same with the profile p at r given, for a bubble at speed v.
fn change_in(y: Ray, r: f32, p: vec3f, v: f32) -> Ray {
  let pull = v * y.q.x * p.z / max(r, 1e-6);
  return Ray(normalize(y.q) + vec3f(v * p.y, 0.0, 0.0), pull * y.at);
}

fn ahead(y: Ray, k: Ray, h: f32) -> Ray {
  return Ray(y.at + h * k.at, y.q + h * k.q);
}

// One RK4 step from y, where y changes by k1 and has travelled for `age`.
fn step_ray(y: Ray, k1: Ray, h: f32, age: f32) -> Ray {
  let v = speed(age + 0.5 * h);
  let k2 = change(ahead(y, k1, 0.5 * h), v);
  let k3 = change(ahead(y, k2, 0.5 * h), v);
  let k4 = change(ahead(y, k3, h), speed(age + h));
  return Ray(
    y.at + (h / 6.0) * (k1.at + 2.0 * k2.at + 2.0 * k3.at + k4.at),
    y.q + (h / 6.0) * (k1.q + 2.0 * k2.q + 2.0 * k3.q + k4.q),
  );
}

// Short steps in the wall, and where space runs fast. `rest` is 1 − f at r.
fn step_length(r: f32, rest: f32) -> f32 {
  let wall = 1.0 / P.bubble.z;
  let off = max(abs(r - P.bubble.y) - wall, 0.0);
  return P.proj.w * (wall + 0.5 * off) / (1.0 + P.bubble.x * min(2.0 * rest, 1.0));
}

// When a ray from outside reaches the bubble at its full speed, or −1.
fn entry(y: Ray) -> f32 {
  let d = normalize(y.q) + vec3f(P.bubble.x, 0.0, 0.0);
  let half = dot(y.at, d);
  let c = dot(y.at, y.at) - P.bubble.w * P.bubble.w;
  let root = half * half - dot(d, d) * c;
  if (half >= 0.0 || root <= 0.0) {
    return -1.0;
  }
  return c / (-half + sqrt(root));
}
