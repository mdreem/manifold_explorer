// Follows one ray back in time to the star or the sky.

struct Seen {
  hit: bool,
  // For a hit the outward direction of the place on the star, in space (not turned with it), and
  // how long the light took. Otherwise the direction in the sky.
  d: vec3f,
  delay: f32,
};

const LIGHT_RING_U = 1.0 / 3.0;
const MAX_STEPS = 300;
// Longest step in φ (rad), and largest change of u in one step as a share of u.
const STEP_ANGLE = 0.2;
const STEP_CLIMB = 0.4;

fn barrier(u: f32) -> f32 {
  return u * u * (1.0 - 2.0 * u);
}

fn radial_time(r: f32) -> f32 {
  return r + 2.0 * log(0.5 * r - 1.0);
}

fn bend(s: vec2f) -> vec2f {
  return vec2f(s.y, s.x * (3.0 * s.x - 1.0));
}

// One RK4 step of u″ = 3u² − u.
fn step_ray(s: vec2f, h: f32) -> vec2f {
  let k1 = bend(s);
  let k2 = bend(s + 0.5 * h * k1);
  let k3 = bend(s + 0.5 * h * k2);
  let k4 = bend(s + h * k3);
  return s + (h / 6.0) * (k1 + 2.0 * k2 + 2.0 * k3 + k4);
}

// Whether the ray has reached the ground. One that grazes it is at its lowest there.
fn on_ground(s: vec2f, goal: f32, inward: bool) -> bool {
  return s.x >= goal || (inward && s.y <= 0.0);
}

// The ray seen in direction q by someone held in place at the camera.
fn follow(q: vec3f) -> Seen {
  let r = P.cam.w;
  let n = P.cam.xyz / r;
  let v = normalize(q);
  let up = dot(n, v);
  let flat_part = v - up * n;
  let aside = length(flat_part);
  let radius = P.star.x;
  if (P.look.y < 0.5) {
    return straight(v, up);
  }
  if (aside < 1e-5) {
    if (up > 0.0) {
      return Seen(false, n, 0.0);
    }
    return Seen(true, n, radial_time(r) - radial_time(radius));
  }
  let t = flat_part / aside;
  let rate = clock_rate(r);
  let b = r * aside / rate;
  let inward = up < 0.0;
  let goal = 1.0 / radius;
  var s = vec2f(1.0 / r, -rate * up / (r * aside));
  // Known beforehand (meetsStar in star.ts), so no ray is lost at the edge.
  let over = 1.0 / (b * b);
  var hit = s.x > LIGHT_RING_U && over < barrier(LIGHT_RING_U);
  if (inward) {
    hit = s.x >= LIGHT_RING_U || over > barrier(min(goal, LIGHT_RING_U));
  }
  let away = min(0.01, 0.25 * s.x);
  var phi = 0.0;
  var late = 0.0;
  for (var i = 0; i < MAX_STEPS; i++) {
    if (!hit && s.y < 0.0 && s.x < away) {
      break;
    }
    var h = P.proj.w * min(STEP_ANGLE, STEP_CLIMB * s.x / max(abs(s.y), 1e-6));
    var next = step_ray(s, h);
    let last = hit && on_ground(next, goal, inward);
    if (last) {
      var lo = 0.0;
      var hi = h;
      for (var j = 0; j < 8; j++) {
        h = 0.5 * (lo + hi);
        if (on_ground(step_ray(s, h), goal, inward)) {
          hi = h;
        } else {
          lo = h;
        }
      }
      // What is left is so short that u changes evenly in it.
      let above = step_ray(s, lo).x;
      let below = step_ray(s, hi).x;
      h = mix(lo, hi, clamp((goal - above) / max(below - above, 1e-9), 0.0, 1.0));
      next = step_ray(s, h);
    }
    if (hit) {
      // The time beyond that of the straight way in.
      let middle = step_ray(s, 0.5 * h);
      late += (h / 6.0) * b
        * (1.0 / (1.0 + b * s.y) + 4.0 / (1.0 + b * middle.y) + 1.0 / (1.0 + b * next.y));
    }
    s = next;
    phi += h;
    if (last) {
      break;
    }
  }
  if (hit) {
    return Seen(true, cos(phi) * n + sin(phi) * t, radial_time(r) - radial_time(radius) + late);
  }
  // Nearly straight on from here: u = sin(φ∞ − φ)/b.
  let end = phi + atan2(s.x, -s.y);
  return Seen(false, cos(end) * n + sin(end) * t, 0.0);
}

// The same if gravity did not bend light: a line in these coordinates.
fn straight(v: vec3f, up: f32) -> Seen {
  let r = P.cam.w;
  let radius = P.star.x;
  let root = radius * radius - r * r * (1.0 - up * up);
  if (up < 0.0 && root > 0.0) {
    let far = -r * up - sqrt(root);
    return Seen(true, normalize(P.cam.xyz + far * v), far);
  }
  return Seen(false, v, 0.0);
}
