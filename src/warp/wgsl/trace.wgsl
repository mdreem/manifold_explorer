// Follows one ray back in time to what it shows. Where light goes straight, as outside the bubble's
// reach, one step is enough, however long. Only the rest is integrated.

// Light this much redder than when it left is black: there is no need to follow it further.
const DARK = 1e12;
const MAX_STEPS = 600;
const ENDLESS = 1e6;

struct Seen {
  what: i32,
  // The ray's end: its q there, and where it is (X for the ship, the place on the track otherwise).
  q: vec3f,
  at: vec3f,
  normal: vec3f,
  id: f32,
  // Over how long the light has travelled.
  age: f32,
  // What its frequency was for its sender (1 for the camera).
  sent: f32,
  // Where it crossed the grid first, when, and its frequency there. The grid lets light through.
  crossed: vec4f,
  // The wall's glow, as an aid to the eye.
  glow: f32,
};

var<private> seen: Seen;

// Frequency for something that stands still along the track, at r from the bubble's centre.
fn sent_by_track(q: vec3f, r: f32) -> f32 {
  let river = speed(seen.age) * profile(min(r, P.bubble.w)).x;
  return (length(q) - river * q.x) / sqrt(max(1.0 - river * river, 1e-3));
}

// Whether the straight piece from w along u (for `reach`) ends on a beacon. Notes the grid.
fn on_track(w: vec3f, u: vec3f, reach: f32, q: vec3f, r: f32) -> bool {
  let half = P.scene.y;
  if (half <= 0.0) {
    return false;
  }
  // A short piece in the middle of the track meets nothing.
  let end = w + u * min(reach, 1e4);
  if (max(length(w.yz), length(end.yz)) < half - BEACON) {
    return false;
  }
  let hit = beacons(w, u, reach);
  if (P.scene.z > 0.5 && seen.crossed.w == 0.0) {
    let s = (-half - w.z) / u.z;
    if (s > 0.0 && s < hit.s) {
      seen.crossed = vec4f(w.xy + s * u.xy, seen.age + s, sent_by_track(q, r));
    }
  }
  if (hit.what == NOTHING) {
    return false;
  }
  seen.what = hit.what;
  seen.at = w + hit.s * u;
  seen.normal = hit.normal;
  seen.id = hit.id;
  seen.sent = sent_by_track(q, r);
  seen.age += hit.s;
  seen.q = q;
  return true;
}

// Where X is along the track, for a ray that has travelled back for `age`.
fn track_place(x: vec3f, age: f32) -> vec3f {
  return x + vec3f(P.cam.w - behind(age), 0.0, 0.0);
}

// How long a ray outside goes on until it reaches the bubble at its full speed: ENDLESS if it never does, 0 if it is there.
fn until_entry(y: Ray) -> f32 {
  let s = entry(y);
  // At the rim itself rounding can put s just below 0.
  return select(select(s, 0.0, s < 1e-3), ENDLESS, s < -0.5);
}

// Whether the piece from y to `next`, which takes h, ends on the ship.
fn on_ship(y: Ray, next: Ray, h: f32) -> bool {
  if (P.scene.x <= 0.0) {
    return false;
  }
  let part = meet_ship(y.at, next.at);
  if (part < 0.0) {
    return false;
  }
  seen.what = SHIP_HIT;
  seen.at = mix(y.at, next.at, part);
  seen.q = mix(y.q, next.q, part);
  seen.age += part * h;
  // The ship stands still in the bubble's frame, where space runs back at v (1 − f).
  let river = speed(seen.age) * profile(length(seen.at)).y;
  seen.sent = (length(seen.q) + river * seen.q.x) / sqrt(max(1.0 - river * river, 1e-3));
  return true;
}

// Whether the straight piece from w along u (for `reach`) ends on the ship that waits, or on a beacon.
fn on_scene(w: vec3f, u: vec3f, reach: f32, q: vec3f, r: f32) -> bool {
  let s = meet_host(w, u, reach);
  if (on_track(w, u, select(s, reach, s < 0.0), q, r)) {
    return true;
  }
  if (s < 0.0) {
    return false;
  }
  seen.what = HOST_HIT;
  seen.at = w + s * u;
  seen.q = q;
  seen.sent = sent_by_track(q, r);
  seen.age += s;
  return true;
}

fn follow(start: Ray) {
  seen = Seen(SKY, start.q, vec3f(0.0), vec3f(0.0), 0.0, 0.0, 1.0, vec4f(0.0), 0.0);
  var y = start;
  let first = length(start.q);
  for (var i = 0; i < MAX_STEPS; i++) {
    let r = length(y.at);
    let age = seen.age;
    let w = track_place(y.at, age);
    // The next piece: how long it takes, where it ends, and its way along the track.
    var h = straight(y, r, age);
    var next: Ray;
    var u: vec3f;
    var long: f32;
    if (h > 0.0) {
      u = normalize(y.q);
      long = h;
      next = Ray(y.at + h * u + vec3f(behind(age + h) - behind(age), 0.0, 0.0), y.q);
    } else {
      let p = profile(r);
      let v = speed(age);
      h = step_length(r, p.y);
      next = step_ray(y, change_in(y, r, p, v), h, age);
      seen.glow += abs(p.z) * h * wall_strength(v);
      let piece = track_place(next.at, age + h) - w;
      long = length(piece);
      u = piece / max(long, 1e-6);
    }
    if (h < ENDLESS && on_ship(y, next, h)) {
      return;
    }
    if (long > 1e-6 && on_scene(w, u, long, next.q, r)) {
      return;
    }
    if (h >= ENDLESS) {
      seen.q = y.q;
      seen.sent = length(y.q);
      return;
    }
    seen.age = age + h;
    y = next;
    if (length(y.q) > DARK * first) {
      break;
    }
  }
  // It hangs at the horizon: its light is redder than any eye can see.
  seen.q = y.q;
  seen.sent = max(length(y.q), 1e6);
}
