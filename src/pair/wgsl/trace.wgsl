// Follows one ray back in time to the sky or to one of the holes, as `trace` in src/pair/geometry.ts.

const SKY = 0;
const FIRST = 1;
const SECOND = 2;
// Rays that go round and round are given up. They end in the dark, among the finest lines of the shadows.
const LOST = 3;
const MAX_STEPS = 800;

struct Seen {
  what: i32,
  sky: vec3f,  // where on the sky
};

// Where a ray far out points in the end: the asymptote of a hyperbola round a mass 2M.
fn asymptote(x: vec3f, p: vec3f) -> vec3f {
  let k = 2.0 * P.reach.w;
  let r = length(x);
  let l = cross(x, p);
  let a = cross(p, l) - (k / r) * x;
  let speed = sqrt(max(dot(p, p) - 2.0 * k / r, 0.0));
  return normalize(speed * cross(l, a) - k * a);
}

// The ray that starts at x in direction `way`.
fn follow(start: vec3f, way: vec3f) -> Seen {
  var x = start;
  var p = way;
  for (var i = 0; i < MAX_STEPS; i++) {
    let a = x - P.first.xyz;
    let b = x - P.second.xyz;
    let da = length(a);
    let db = select(1e9, length(b), P.second.w > 0.0);
    if (da < P.reach.x && dot(a, p) <= 0.0) {
      return Seen(FIRST, vec3f(0.0));
    }
    if (db < P.reach.y && dot(b, p) <= 0.0) {
      return Seen(SECOND, vec3f(0.0));
    }
    let u = potential(x);
    // |x′| = U² holds for ever. Restoring it keeps errors from adding up.
    let speed = u.w * u.w;
    p *= speed / sqrt(dot(p, p));
    let outward = dot(x, p) > 0.0;
    if (outward && dot(x, x) > P.reach.z * P.reach.z) {
      return Seen(SKY, asymptote(x, p));
    }
    let near = min(da, db);
    let stretch = select(1.0, min(1.0 + near / (5.0 * P.reach.w), 3.0), outward);
    let h = P.proj.w * stretch * near / speed;
    // Nyström's method of fourth order.
    let k1 = pull_of(u);
    let k2 = pull_of(potential(x + h * (0.5 * p + 0.125 * h * k1)));
    let k3 = pull_of(potential(x + h * (p + 0.5 * h * k2)));
    x += h * (p + (h / 6.0) * (k1 + 2.0 * k2));
    p += (h / 6.0) * (k1 + 4.0 * k2 + k3);
  }
  return Seen(LOST, vec3f(0.0));
}
