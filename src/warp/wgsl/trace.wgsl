// Follows one ray back in time to what it shows. Outside the bubble's reach light goes straight, so
// those parts take one step each, however long. Only the part inside is integrated.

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
  let river = P.bubble.x * profile(min(r, P.bubble.w)).x;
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
  return x + vec3f(P.cam.w - P.bubble.x * age, 0.0, 0.0);
}

fn follow(start: Ray) {
  seen = Seen(SKY, start.q, vec3f(0.0), vec3f(0.0), 0.0, 0.0, 1.0, vec4f(0.0), 0.0);
  var y = start;
  let v = P.bubble.x;
  let far = P.bubble.w;
  if (length(y.at) >= far) {
    let s = entry(y);
    let u = normalize(y.q);
    let reach = select(s, ENDLESS, s < 0.0);
    if (on_track(track_place(y.at, 0.0), u, reach, y.q, far)) {
      return;
    }
    if (s < 0.0) {
      seen.sent = length(y.q);
      return;
    }
    y.at += s * (u + vec3f(v, 0.0, 0.0));
    seen.age = s;
  }
  let first = length(start.q);
  var out = false;
  for (var i = 0; i < MAX_STEPS; i++) {
    let r = length(y.at);
    let p = profile(r);
    let h = step_length(r, p.y);
    let next = step_ray(y, change_in(y, r, p), h);
    seen.glow += abs(p.z) * h;
    if (P.scene.x > 0.0) {
      let part = meet_ship(y.at, next.at);
      if (part >= 0.0) {
        seen.what = SHIP_HIT;
        seen.at = mix(y.at, next.at, part);
        seen.q = mix(y.q, next.q, part);
        seen.age += part * h;
        // The ship stands still in the bubble's frame, where space runs back at v (1 − f).
        let river = v * profile(length(seen.at)).y;
        seen.sent = (length(seen.q) + river * seen.q.x) / sqrt(max(1.0 - river * river, 1e-3));
        return;
      }
    }
    let w = track_place(y.at, seen.age);
    let piece = track_place(next.at, seen.age + h) - w;
    let long = length(piece);
    if (long > 1e-6) {
      let before = seen.age;
      if (on_track(w, piece / long, long, next.q, r)) {
        return;
      }
      seen.age = before + h;
    } else {
      seen.age += h;
    }
    y = next;
    if (length(y.at) >= far) {
      out = true;
      break;
    }
    if (length(y.q) > DARK * first) {
      break;
    }
  }
  seen.q = y.q;
  seen.sent = length(y.q);
  if (!out) {
    // It hangs at the horizon: its light is redder than any eye can see.
    seen.sent = max(seen.sent, 1e6);
    return;
  }
  _ = on_track(track_place(y.at, seen.age), normalize(y.q), ENDLESS, y.q, far);
}
