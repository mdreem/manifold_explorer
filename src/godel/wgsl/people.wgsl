// You and the time traveller. Whoever stands still is found by formula, like the Earth. Whoever walks is
// looked up at the time when the light left, which makes light delay and copies come out by themselves.
#include "people/traced"

// As in src/godel/params.ts.
const WAY_MOMENTS = 128u;
const WAY_STRIDE = 257u;
// Part i begins at WAY_STRIDE i with (first time, last time). Each moment then has two entries:
// (x, y, heading, speed) and (clock in s, frame of the walk).
@group(0) @binding(8) var<storage, read> way: array<vec4f>;

const TALL = 2.4;
const WIDE = 0.62;
const CLOCK_AT = vec3f(0.0, 2.1, 0.0);
const CLOCK_SIZE = 0.24;
// Frames per second of the standing clip.
const IDLE_FPS = 15.0;

// Metres right, up and back of someone's feet.
fn to_person(at: vec2f, z: f32, heading: f32) -> vec3f {
  let e = vec2f(cos(heading), sin(heading));
  return vec3f(at.x * e.y - at.y * e.x, z, -dot(at, e));
}

// Notes what the piece from a to b of a ray meets of a person, if it comes before all else. The piece goes
// from h0 to h1.
fn meet_body(a: vec3f, b: vec3f, h0: f32, h1: f32, who: f32, frame: f32, standing: bool, clock: f32, shift: f32) -> bool {
  let p = meet_person(u32(who), frame, standing, a, b);
  var s = p.s;
  var found = Hit(mix(h0, h1, s), PERSON, p.normal, p.uv, select(0.0, 1.0, clock >= 0.0), shift);
  if (clock >= 0.0) {
    let d = b - a;
    let o = a - CLOCK_AT;
    let along = -dot(o, d) / dot(d, d);
    let c = o + along * d;
    let half = CLOCK_SIZE * CLOCK_SIZE - dot(c, c);
    let near = along - sqrt(max(half, 0.0) / dot(d, d));
    if (half > 0.0 && near >= 0.0 && near < min(s, 1.0)) {
      // Its face always looks along the ray, so that it can be read from everywhere.
      let right = normalize(cross(d, vec3f(0.0, 1.0, 0.0)) + vec3f(1e-6, 0.0, 0.0));
      let up = normalize(cross(right, d));
      s = near;
      found = Hit(mix(h0, h1, s), CLOCK, vec3f(dot(c, right), dot(c, up), 0.0) / CLOCK_SIZE, vec2f(0.0), clock, shift);
    }
  }
  if (s <= 1.0 && found.h < hit.h) {
    hit = found;
  }
  return s <= 1.0;
}

fn meet_standing(r: Ray, i: i32) {
  let b = P.bodies[i];
  if (b.time.w < 0.0) {
    return;
  }
  let span = close_to(r, b.at.xy, WIDE);
  if (span.y < span.x) {
    return;
  }
  // Only rounds on which the ray is between the feet and the top.
  let low = b.at.z;
  let enter = select(low + TALL, low, r.s >= 0.0);
  let s = steep(r);
  var n = max(ceil((enter - length_at(r, span.y) * s) / (length_at(r, PI) * s)), 0.0);
  // Your own eyes are inside of you: you see yourself only after light has gone round.
  if (i == 0) {
    n = max(n, 1.0);
  }
  let leave = select(low, low + TALL, r.s >= 0.0);
  let last = floor((leave - length_at(r, span.x) * s) / (length_at(r, PI) * s));
  // Close to level the rounds hardly differ. A few of them, spread out, stand for all.
  let stride = max(1.0, floor((last - n + 1.0) / 10.0));
  for (var k = 0; k < 11; k++) {
    if (n > last) {
      return;
    }
    let h0 = max(span.x + PI * n, 0.0);
    let h1 = span.y + PI * n;
    if (h0 > hit.h) {
      return;
    }
    if (h1 > h0) {
      let near0 = near(r, b.at.xy, h0);
      let near1 = near(r, b.at.xy, h1);
      let then = -ago(r, h0) + near0.later;
      if (then >= b.time.x && then <= b.time.y) {
        let p0 = to_person(near0.at, r.s * length_at(r, h0) - low, b.at.w);
        let p1 = to_person(near1.at, r.s * length_at(r, h1) - low, b.at.w);
        let clock = max(b.time.z + then / P.proj.w, 0.0);
        let frame = IDLE_FPS * clock;
        if (meet_body(p0, p1, h0, h1, b.time.w, frame, true, select(clock, -1.0, i == 0), 1.0)) {
          return;
        }
      }
    }
    n += stride;
  }
}

struct Walker {
  p: vec3f,     // the ray's place from the walker, in the walker's own rest frame
  far: f32,     // the same distance for those who stand there
  at: vec3f,    // the same place in the axes of those who stand there, x along the walk
  speed: f32,
  late: f32,    // how much later it is there than at the walker's middle, by the walker's clock
  clock: f32,
  frame: f32,
};

// The ray at the angle h, as the walker of part `first` has it who was there at the same time.
fn walker(r: Ray, h: f32, first: u32) -> Walker {
  return walker_later(r, h, first, 0.0);
}

// The same with the walker taken from this much later.
fn walker_later(r: Ray, h: f32, first: u32, shift: f32) -> Walker {
  let span = way[first].xy;
  let t = clamp((shift - ago(r, h) - span.x) / (span.y - span.x), 0.0, 1.0) * f32(WAY_MOMENTS - 1u);
  let i = min(u32(t), WAY_MOMENTS - 2u);
  let f = t - f32(i);
  let k = first + 1u + 2u * i;
  let m = mix(way[k], way[k + 2u], f);
  let more = mix(way[k + 1u], way[k + 3u], f);
  let n = near(r, m.xy, h);
  let z = r.s * length_at(r, h) - P.bodies[1].at.z;
  let p = to_person(n.at, z, m.z);
  let v = m.w;
  // To the matter around, a walker is shortened by γ. The ray's place and the walker's are taken at the same
  // time of the camera, which differs from the same time there by n.later.
  let slow = sqrt(1.0 - v * v);
  let ahead = (-p.z - v * n.later) / slow;
  let late = (n.later + v * p.z) / slow;
  return Walker(vec3f(p.x, p.y, -ahead), length(n.at), vec3f(-p.z, p.x, z), v, late, more.x, more.y);
}

fn meet_walker(r: Ray) {
  let who = P.more.y;
  if (who < 0.0) {
    return;
  }
  let R = P.cam.w;
  // Metres of light travel per round.
  let per_round = PI * R * (ROOT2 - 1.0 / r.w);
  let low = P.bodies[1].at.z;
  for (var part = 0; part < i32(P.scene.w); part++) {
    let first = WAY_STRIDE * u32(part);
    let span = way[first].xy;
    if (span.x > 0.0) {
      continue;
    }
    var begin = PI * floor(max(-span.y, 0.0) / per_round);
    var to = PI * ceil(-span.x / per_round);
    // While the ray is between their feet and the clock.
    if (abs(r.s) > 1e-6) {
      let a = angle_at(r, low / r.s);
      let b = angle_at(r, (low + TALL) / r.s);
      begin = max(begin, min(a, b));
      to = min(to, max(a, b));
    } else if (low > 0.0 || low + TALL < 0.0) {
      continue;
    }
    to = min(to, hit.h);
    if (to <= begin) {
      continue;
    }
    let steps = min(ceil((to - begin) / (PI / 40.0)), 160.0);
    let dh = (to - begin) / steps;
    var last = walker(r, begin, first);
    for (var i = 1.0; i <= steps; i += 1.0) {
      // Light and walker together get closer by less than 2 m for each metre of the ray. So whoever is
      // far off can be passed over for a while.
      let leap = floor((R * asinh(last.far / R) - 2.0) / (2.2 * length_at(r, dh)));
      if (leap >= 1.0) {
        i += leap;
        if (i > steps) {
          break;
        }
        last = walker(r, begin + dh * (i - 1.0), first);
      }
      let h1 = begin + dh * i;
      let next = walker(r, h1, first);
      // How near this piece comes to them.
      let d = next.p - last.p;
      let s = clamp(-dot(last.p.xz, d.xz) / max(dot(d.xz, d.xz), 1e-9), 0.0, 1.0);
      let gap = last.p + s * d;
      if (min(last.far, next.far) < 2.5 && length(gap.xz) < 1.5 * WIDE) {
        // Again from closer by, since their way is not straight. Then one piece, just long enough, on
        // which their pose is the one at its middle.
        var middle = h1 - dh * (1.0 - s);
        for (var j = 0; j < 2; j++) {
          let a = walker(r, middle - 0.1 * dh, first).p;
          let e = walker(r, middle + 0.1 * dh, first).p - a;
          middle += 0.2 * dh * clamp(-dot(a.xz, e.xz) / max(dot(e.xz, e.xz), 1e-9) - 0.5, -3.0, 3.0);
        }
        let at = walker(r, middle, first);
        let before = walker(r, middle - 0.05 * dh, first);
        let half = 0.05 * dh * min(1.2 * WIDE / max(distance(at.p, before.p), 1e-4), 40.0);
        let a = walker(r, middle - half, first);
        let b = walker(r, middle + half, first);
        let then = -ago(r, middle);
        if (then >= span.x && then <= span.y) {
          let ahead = normalize(b.at - a.at).x;
          let shift = sqrt(1.0 - at.speed * at.speed) / (1.0 + at.speed * ahead);
          // Light needs so long to cross a walker, at this slow speed of light, that it finds front and back in
          // different steps. All of them is shown as they were when it passed their middle.
          let off = (at.late + dot(at.p, normalize(b.p - a.p))) / sqrt(1.0 - at.speed * at.speed);
          let pose = walker_later(r, middle, first, off).frame;
          if (meet_body(a.p, b.p, middle - half, middle + half, who, pose, false, at.clock, shift)) {
            return;
          }
        }
      }
      last = next;
    }
  }
}

// One digit in a box from (−0.5, −1) to (0.5, 1): the seven bars of a pocket calculator.
fn digit(p: vec2f, d: i32) -> f32 {
  var bars = array<i32, 10>(119, 36, 93, 109, 46, 107, 123, 37, 127, 111);
  let on = bars[d];
  let across = array<vec2f, 3>(vec2f(0.0, 0.85), vec2f(0.0, 0.0), vec2f(0.0, -0.85));
  let down = array<vec2f, 4>(vec2f(-0.42, 0.43), vec2f(0.42, 0.43), vec2f(-0.42, -0.43), vec2f(0.42, -0.43));
  // Bits: 1 top, 2 upper left, 4 upper right, 8 middle, 16 lower left, 32 lower right, 64 bottom.
  var gap = 9.0;
  for (var i = 0u; i < 3u; i++) {
    if ((on & (1 << (3u * i))) != 0) {
      let q = abs(p - across[i]) - vec2f(0.32, 0.0);
      gap = min(gap, length(max(q, vec2f(0.0))));
    }
  }
  for (var i = 0u; i < 4u; i++) {
    if ((on & (1 << (1u + i + i / 2u))) != 0) {
      let q = abs(p - down[i]) - vec2f(0.0, 0.32);
      gap = min(gap, length(max(q, vec2f(0.0))));
    }
  }
  return 1.0 - smoothstep(0.09, 0.15, gap);
}

// The clock's face at p (−1 to 1 each way): seconds of the traveller's own time. The rim is a hand that
// goes round once a minute.
fn clock_colour(p: vec2f, seconds: f32) -> vec3f {
  let r = length(p);
  let number = clamp(i32(floor(seconds)), 0, 999);
  let count = select(select(1, 2, number > 9), 3, number > 99);
  let tint = 0.5 + 0.5 * cos(TURN * (seconds / 110.0 + vec3f(0.42, 0.75, 0.08)));
  var ink = 0.0;
  var rest = number;
  let tall = select(0.42, 0.34, count == 3);
  for (var i = 0; i < count; i++) {
    let x = (0.5 * f32(count - 1) - f32(i)) * 1.4;
    let q = p / tall - vec2f(x, 0.0);
    if (abs(q.x) < 0.7 && abs(q.y) < 1.2) {
      ink = max(ink, digit(q, rest % 10));
    }
    rest /= 10;
  }
  if (r > 0.82) {
    let hand = fract(atan2(p.x, p.y) / TURN + 1.0);
    return select(0.25, 1.3, hand < fract(seconds / 60.0)) * (0.2 + tint);
  }
  return mix(vec3f(0.02, 0.03, 0.05) + 0.1 * tint, vec3f(1.6), ink);
}

@group(0) @binding(7) var<storage, read> people: array<vec4u>;
@group(0) @binding(2) var looks: texture_2d_array<f32>;

fn person_colour(uv: vec2f, n: vec3f, which: f32, level: f32) -> vec3f {
  let c = pow(textureSampleLevel(looks, map_sampler, uv, i32(which), level).rgb, vec3f(2.2));
  let light = 0.4 + 0.35 * n.y + 0.75 * max(dot(n, normalize(vec3f(-0.4, 0.6, -0.7))), 0.0);
  return c * light * 1.25;
}
