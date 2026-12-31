// What stands along the bubble's track, and the ship in it. The track is at rest far from the bubble.
// Its x is the bubble's place plus X, and so runs back at v for a ray followed back in time.

// Beacons stand in rows left, right and above, this far apart and this large.
const SPACING = 6.0;
const BEACON = 0.5;

const NOTHING = 0;
const SKY = 1;
const BEACON_HIT = 2;
const SHIP_HIT = 3;
const HOST_HIT = 4;

// Where a straight piece of a ray meets something: how far along, what, and its normal.
struct Meeting {
  s: f32,
  what: i32,
  normal: vec3f,
  id: f32,  // which beacon
};

// The nearest beacon along w + s u for 0 < s < reach. Within a row's cylinder a ray meets one of the
// next few beacons or none.
fn beacons(w: vec3f, u: vec3f, reach: f32) -> Meeting {
  var best = Meeting(reach, NOTHING, vec3f(0.0), 0.0);
  let half = P.scene.y;
  let across = dot(u.yz, u.yz);
  for (var row = 0; row < 3; row++) {
    let axis = select(vec2f(0.0, half), vec2f(select(-half, half, row == 0), 0.0), row < 2);
    let o = w.yz - axis;
    let b = dot(o, u.yz);
    let root = b * b - across * (dot(o, o) - BEACON * BEACON);
    if (root <= 0.0) {
      continue;
    }
    let wide = sqrt(root);
    let s0 = max((-b - wide) / max(across, 1e-9), 0.0);
    let s1 = min((-b + wide) / max(across, 1e-9), best.s);
    if (s1 <= s0) {
      continue;
    }
    let way = select(-1.0, 1.0, u.x >= 0.0);
    let k0 = round((w.x + u.x * s0) / SPACING);
    for (var i = 0; i < 4; i++) {
      let k = k0 + way * f32(i);
      let c = w - vec3f(k * SPACING, axis);
      let bc = dot(c, u);
      let hit = bc * bc - dot(c, c) + BEACON * BEACON;
      let s = -bc - sqrt(max(hit, 0.0));
      if (hit > 0.0 && s > 0.0 && s < best.s) {
        best = Meeting(s, BEACON_HIT, (c + s * u) / BEACON, k + 31.0 * f32(row));
        break;
      }
    }
  }
  return best;
}

// The ship, in units of its size and about its centre: a slim hull along x inside a ring.
fn ship_distance(p: vec3f) -> f32 {
  let x = clamp(p.x, -0.75, 0.75);
  let girth = 0.16 - 0.1 * smoothstep(0.1, 0.8, x) - 0.04 * smoothstep(0.3, 0.75, -x);
  let hull = length(p - vec3f(x, 0.0, 0.0)) - girth;
  let ring = length(vec2f(length(p.yz) - 0.62, 0.45 * p.x)) - 0.06;
  let spoke = max(abs(p.x) - 0.09, abs(p.z) - 0.02);
  let wings = max(spoke, abs(p.y) - 0.62);
  return min(hull, min(ring, wings));
}

fn ship_normal(p: vec3f) -> vec3f {
  let e = vec2f(0.002, -0.002);
  return normalize(
    e.xyy * ship_distance(p + e.xyy) + e.yyx * ship_distance(p + e.yyx)
      + e.yxy * ship_distance(p + e.yxy) + e.xxx * ship_distance(p + e.xxx),
  );
}

// Where the piece of a ray from a to b meets the ship, as a part of it from 0 to 1, or −1.
fn meet_ship(a: vec3f, b: vec3f) -> f32 {
  let size = P.scene.x;
  return meet_hull((a - P.ship.xyz) / size, (b - a) / size);
}

// The same for the piece from p to p + d, in units of the ship's size and about its centre.
fn meet_hull(p: vec3f, d: vec3f) -> f32 {
  let far = length(d);
  // A ray that hangs at the horizon does not get on.
  if (far < 1e-6) {
    return -1.0;
  }
  let u = d / far;
  // Nothing to see unless the piece comes near the ship.
  let middle = -dot(p, u);
  let nearest = p + clamp(middle, 0.0, far) * u;
  if (dot(nearest, nearest) > 1.0) {
    return -1.0;
  }
  var s = max(middle - 1.0, 0.0);
  for (var i = 0; i < 48; i++) {
    let gap = ship_distance(p + s * u);
    if (gap < 0.001) {
      return s / far;
    }
    s += 0.8 * gap;
    if (s > far) {
      break;
    }
  }
  return -1.0;
}

// Colour of the ship at p (as above), lit from above and ahead, with a glowing ring edge.
fn ship_colour(p: vec3f, n: vec3f) -> vec3f {
  let lamp = 0.25 + 0.75 * max(dot(n, normalize(vec3f(0.35, 0.3, 0.9))), 0.0);
  let ring = length(p.yz) > 0.54;
  var c = select(vec3f(0.62, 0.65, 0.7), vec3f(0.42, 0.46, 0.55), ring) * lamp;
  if (ring && abs(p.x) < 0.035) {
    c = vec3f(0.35, 0.8, 1.2);
  }
  if (p.x < -0.82 && !ring) {
    c = vec3f(1.5, 0.75, 0.3);
  }
  if (p.x > 0.3 && p.x < 0.42 && n.z > 0.25 && !ring) {
    c = vec3f(1.1, 0.95, 0.6);
  }
  return c;
}

// A beacon: a chequered ball that glows, orange and blue by turns. `soft` blurs squares smaller than a pixel.
fn beacon_colour(n: vec3f, id: f32, soft: f32, facing: f32) -> vec3f {
  let lat = asin(clamp(n.z, -1.0, 1.0)) / 0.5236;
  let lon = atan2(n.y, n.x) / 0.5236;
  let odd = ((i32(floor(lat)) + i32(floor(lon))) & 1) != 0;
  let shade = mix(select(0.35, 1.0, odd), 0.68, soft);
  let warm = (i32(round(id)) & 1) == 0;
  return select(vec3f(0.2, 0.5, 1.0), vec3f(1.0, 0.5, 0.14), warm) * shade * (0.45 + 0.55 * facing);
}

// Light of the grid under the track, where `at` is the place on it and `wide` what a pixel covers
// there each way: glowing lines one apart, every sixth one brighter.
fn grid_light(at: vec2f, wide: vec2f, away: f32) -> vec3f {
  let w = max(wide, vec2f(1e-4));
  let thin = lines(at, w, 0.03);
  let bold = lines(at / SPACING, w / SPACING, 0.012);
  return (vec3f(0.08, 0.3, 0.36) * thin + vec3f(0.12, 0.55, 0.6) * bold) * exp(-away / 45.0);
}

// How much of a pixel lines at whole numbers cover. A line thinner than the pixel dims instead of
// flickering.
fn lines(at: vec2f, wide: vec2f, half: f32) -> f32 {
  let gap = abs(fract(at - 0.5) - 0.5);
  let seen = max(vec2f(half), 0.75 * wide);
  let on = (1.0 - smoothstep(seen - 0.75 * wide, seen + 0.75 * wide, gap)) * (half / seen);
  let mean = vec2f(2.0 * half);
  let c = mix(on, mean, smoothstep(vec2f(0.4), vec2f(1.0), wide));
  return max(c.x, c.y);
}
