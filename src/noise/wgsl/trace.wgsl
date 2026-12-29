// Follows one ray back in time, as `trace` in src/noise/geometry.ts, to what it comes from.

const SKY = 0;
const PLANET = 1;
const WALL = 2;
// In strong noise light can go round and round. Such rays are given up and stay dark.
const LOST = 3;
const MAX_STEPS = 400;

struct Seen {
  what: i32,
  // A unit vector: where on the sky, where on the planet from its middle, or where on the wall from the ball's middle.
  where_: vec3f,
};

fn unit(v: vec3f) -> vec3f {
  return v / sqrt(dot(v, v));
}

// Where on its way from x a straight ray is in the ball: from .x to .y, with .y < 0 if never.
fn crossing(x: vec3f, way: vec3f) -> vec2f {
  // From the point nearest to the middle, which keeps its digits also for a camera far away.
  let b = dot(x, way);
  let aside = x - b * way;
  let d = BALL * BALL - dot(aside, aside);
  if (d <= 0.0) {
    return vec2f(0.0, -1.0);
  }
  let root = sqrt(d);
  return vec2f(max(-b - root, 0.0), root - b);
}

// What a straight ray from x meets within a distance, or the sky.
fn meet(x: vec3f, way: vec3f, within: f32) -> Seen {
  let what = i32(P.behind.x);
  let size = P.behind.z;
  if (what == PLANET) {
    let from_ = x - vec3f(0.0, P.behind.y, 0.0);
    let b = dot(from_, way);
    let aside = from_ - b * way;
    let d = size * size - dot(aside, aside);
    let s = -b - sqrt(max(d, 0.0));
    if (d > 0.0 && s > 0.0 && s < within) {
      return Seen(PLANET, unit(from_ + s * way));
    }
  } else if (what == WALL) {
    let s = (P.behind.y - x.y) / way.y;
    let p = x + s * way;
    if (s > 0.0 && s < within && max(abs(p.x), abs(p.z)) < size) {
      return Seen(WALL, unit(p));
    }
  }
  return Seen(SKY, way);
}

struct Ray {
  at: vec3f,
  way: vec3f,
  out: bool,
};

// From a place in the ball, or on its surface, to where the ray leaves it, in so many steps at most.
fn through(start: vec3f, start_way: vec3f, most: i32) -> Ray {
  var x = start;
  var way = start_way;
  let h = P.proj.w;
  for (var i = 0; i < most; i++) {
    x += 0.5 * h * way;
    let slope = potential_at(x).xyz;
    let along = dot(way, slope);
    way = unit(way - (2.0 * h / (1.0 - h * along)) * (slope - along * way));
    x += 0.5 * h * way;
    if (dot(x, x) > BALL * BALL && dot(x, way) > 0.0) {
      return Ray(x, way, true);
    }
  }
  return Ray(x, way, false);
}

// The ray that starts at x in direction `way`, a unit vector.
fn follow(x: vec3f, way: vec3f) -> Seen {
  let span = crossing(x, way);
  if (span.y <= 0.0 || P.strength.w < 0.5) {
    return meet(x, way, 1e9);
  }
  if (span.x > 0.0) {
    let first = meet(x, way, span.x);
    if (first.what != SKY) {
      return first;
    }
  }
  let ray = through(x + span.x * way, way, MAX_STEPS);
  if (!ray.out) {
    return Seen(LOST, vec3f(0.0));
  }
  return meet(ray.at, ray.way, 1e9);
}

// Where the ray traced back from the camera points, k = −e0 + vⁱ eᵢ, for someone at rest there. Its length is the
// light's frequency for them.
fn aim(ndc: vec2f) -> vec3f {
  let v = unit(vec3f(ndc.x / P.proj.x, ndc.y / P.proj.y, -1.0));
  return (-P.e0 + v.x * P.e1 + v.y * P.e2 + v.z * P.e3).xyz;
}
