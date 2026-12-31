// A bubble that comes at full speed, brakes and stops, as in src/warp/arrival.ts. The functions are those
// of motion-steady.wgsl.

// Which part of the braking was still to come at that age: 0 once it has stopped, 1 before it brakes.
fn to_come(age: f32) -> f32 {
  return clamp((age - P.stop.x) / P.stop.y, 0.0, 1.0);
}

fn speed(age: f32) -> f32 {
  let s = to_come(age);
  return P.bubble.x * s * s * (3.0 - 2.0 * s);
}

// How far it still had to go at that age.
fn way_to_go(age: f32) -> f32 {
  let s = to_come(age);
  let cruise = max(age - P.stop.x - P.stop.y, 0.0);
  return P.bubble.x * (P.stop.y * s * s * s * (1.0 - 0.5 * s) + cruise);
}

fn behind(age: f32) -> f32 {
  return way_to_go(age) - way_to_go(0.0);
}

fn straight(y: Ray, r: f32, age: f32) -> f32 {
  // Once the bubble has stopped, space is flat everywhere: there is no bubble any more.
  let stopped = P.stop.x - age;
  if (stopped > 1e-4) {
    return stopped;
  }
  if (r < P.bubble.w) {
    return 0.0;
  }
  // While it brakes, a formula for the meeting would be of the fourth degree. So the ray goes on by as much as
  // it can without a meeting, and by a little more, so as to get there.
  let braking = P.stop.y + stopped;
  if (braking > 1e-4) {
    return min((r - P.bubble.w) / (1.0 + P.bubble.x) + 0.1 / P.bubble.z, braking);
  }
  return until_entry(y);
}

// The painted wall fades as space comes to rest.
fn wall_strength(v: f32) -> f32 {
  return v / max(P.bubble.x, 1e-6);
}

// The ship that waits, nose towards the one that comes. How far along the piece it is met, or −1.
fn meet_host(w: vec3f, u: vec3f, reach: f32) -> f32 {
  if (P.host.w <= 0.0) {
    return -1.0;
  }
  let long = min(reach, 1e4);
  let d = vec3f(-u.x, u.yz) * long / P.host.w;
  let part = meet_hull(host_place(w), d);
  return select(part * long, -1.0, part < 0.0);
}

// A place along the track, in units of that ship's size and about its centre.
fn host_place(w: vec3f) -> vec3f {
  let p = (w - P.host.xyz - vec3f(P.cam.w, 0.0, 0.0)) / P.host.w;
  return vec3f(-p.x, p.yz);
}
