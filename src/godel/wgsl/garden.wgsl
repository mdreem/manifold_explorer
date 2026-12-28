// What stands still in the garden: a floor, a column of lanterns, the Earth, and stars.

const LANTERN_SIZE = 0.3;
const LANTERN_GAP = 2.0;
// Heights of the lowest and of the highest one. Two are left out, where the floor and your eyes are.
const LANTERN_LOW = -11.5;
const LANTERN_COUNT = 18.0;
const LANTERN_LEFT_OUT = vec2f(6.0, 7.0);

// A ball of this size at q (in the camera's coordinates), z above the camera, on the rounds near n: the
// ray's angle where it goes in, or −1.
fn meet_ball(r: Ray, q: vec2f, z: f32, size: f32, span: vec2f, n: f32) -> f32 {
  if (n < 0.0) {
    return -1.0;
  }
  // Only the part between the ball's top and bottom, which keeps it short.
  let s = steep(r);
  let low = angle_at(r, (z - size) / s);
  let high = angle_at(r, (z + size) / s);
  let h0 = max(max(span.x + PI * n, 0.0), min(low, high));
  let h1 = min(span.y + PI * n, max(low, high));
  if (h1 <= h0) {
    return -1.0;
  }
  // Where it would be closest if it went straight, then once more on the ray itself.
  let p0 = from_ball(r, q, z, h0);
  let d = from_ball(r, q, z, h1) - p0;
  let a = dot(d, d);
  var f = clamp(-dot(p0, d) / a, 0.05, 0.95);
  let before = from_ball(r, q, z, mix(h0, h1, f - 0.05));
  let after = from_ball(r, q, z, mix(h0, h1, f + 0.05));
  f = clamp(f + 0.025 * (dot(before, before) - dot(after, after)) / (0.01 * a), 0.0, 1.0);
  let p = from_ball(r, q, z, mix(h0, h1, f));
  let deep = size * size - dot(p, p);
  if (deep <= 0.0) {
    return -1.0;
  }
  // From there back to where it goes in, by Newton's method.
  let middle = f;
  f -= sqrt(deep / a);
  for (var i = 0; i < 3; i++) {
    let here = from_ball(r, q, z, mix(h0, h1, f));
    let slope = min(2.0 * dot(here, d), -0.05 * a * max(middle - f, 0.01));
    f = min(f - (dot(here, here) - size * size) / slope, middle);
  }
  // On its equator a level ray starts right on the ball, so rounding must not lose it.
  if (f < -0.02) {
    return -1.0;
  }
  return mix(h0, h1, max(f, 0.0));
}

fn from_ball(r: Ray, q: vec2f, z: f32, h: f32) -> vec3f {
  return vec3f(near(r, q, h).at, r.s * length_at(r, h) - z);
}

// The first round on which a ray can be within `tall` of height z when it is at the angle `at`.
fn first_round(r: Ray, at: f32, z: f32, tall: f32) -> f32 {
  let s = steep(r);
  let start = length_at(r, at) * s;
  return max(ceil((z - sign(s) * tall - start) / (length_at(r, PI) * s)), 0.0);
}

fn meet_earth(r: Ray) {
  let e = P.earth;
  if (e.w <= 0.0) {
    return;
  }
  let span = close_to(r, e.xy, e.w);
  if (span.y < span.x) {
    return;
  }
  let middle = 0.5 * (span.x + span.y);
  // Half its height where the ray passes it closest.
  let gap = length(near(r, e.xy, middle).at);
  let tall = sqrt(max(e.w * e.w - gap * gap, 0.0));
  let n = first_round(r, middle, e.z, tall);
  for (var i = 0; i < 3; i++) {
    let h = meet_ball(r, e.xy, e.z, e.w, span, n - 1.0 + f32(i));
    if (h > 0.0) {
      if (h < hit.h) {
        hit = Hit(h, EARTH, vec3f(near(r, e.xy, h).at, r.s * length_at(r, h) - e.z) / e.w, vec2f(0.0), 0.0, 1.0);
      }
      return;
    }
  }
}

fn meet_lanterns(r: Ray) {
  if (P.scene.y < 0.5) {
    return;
  }
  let q = P.more.zw;
  let span = close_to(r, q, LANTERN_SIZE);
  if (span.y < span.x) {
    return;
  }
  let up = r.s >= 0.0;
  let base = LANTERN_LOW - P.cam.z;
  // How far the ray has to climb or sink until it can meet one.
  let gap = base + LANTERN_GAP * (LANTERN_LEFT_OUT + vec2f(-1.0, 1.0));
  var goal = 0.0;
  if (gap.x < 0.0 && gap.y > 0.0) {
    goal = select(gap.x, gap.y, up);
  } else if (up) {
    goal = max(base, 0.0);
  } else {
    goal = min(base + LANTERN_GAP * (LANTERN_COUNT - 1.0), 0.0);
  }
  let s = steep(r);
  let next = select(-1.0, 1.0, up);
  var n = first_round(r, span.y, goal, LANTERN_SIZE);
  var which = -100.0;
  for (var i = 0; i < 32; i++) {
    // A steep ray may pass several on one round, a level one goes many rounds before the next.
    let begin = s * length_at(r, max(span.x + PI * n, 0.0)) - next * LANTERN_SIZE - base;
    let end = s * length_at(r, span.y + PI * n) + next * LANTERN_SIZE - base;
    let nearest = select(floor(begin / LANTERN_GAP), ceil(begin / LANTERN_GAP), up);
    if (which == -100.0) {
      which = nearest;
    }
    if (span.x + PI * n > hit.h || select(which, LANTERN_COUNT - 1.0 - which, up) < 0.0) {
      return;
    }
    if ((which * LANTERN_GAP - end) * next > 0.0) {
      n += 1.0;
      which = -100.0;
      continue;
    }
    if (which >= 0.0 && which < LANTERN_COUNT && which != LANTERN_LEFT_OUT.x && which != LANTERN_LEFT_OUT.y) {
      let z = base + which * LANTERN_GAP;
      let got = meet_ball(r, q, z, LANTERN_SIZE, span, n);
      if (got > 0.0) {
        if (got < hit.h) {
          let p = vec3f(near(r, q, got).at, r.s * length_at(r, got) - z) / LANTERN_SIZE;
          hit = Hit(got, LANTERN, p, vec2f(0.0), which, 1.0);
        }
        return;
      }
    }
    which += next;
  }
}

// A chequered ball that glows. Its colour says which one it is.
fn lantern_colour(n: vec3f, id: f32) -> vec3f {
  let lat = asin(clamp(n.z, -1.0, 1.0)) / 0.5236;
  let lon = atan2(n.y, n.x) / 0.5236;
  let odd = ((i32(floor(lat)) + i32(floor(lon))) & 1) != 0;
  let tint = 0.5 + 0.5 * cos(TURN * (id / 9.0 + vec3f(0.0, 0.67, 0.33)));
  return (0.12 + 1.1 * tint) * select(0.4, 1.0, odd);
}

// How much of the even tiles a pixel sees that is `wide` across (Quilez, a box filter).
fn chequer(p: vec2f, wide: vec2f) -> f32 {
  let w = max(wide, vec2f(1e-3));
  let a = 2.0 * (abs(fract((p - 0.5 * w) * 0.5) - 0.5) - abs(fract((p + 0.5 * w) * 0.5) - 0.5)) / w;
  return 0.5 - 0.5 * a.x * a.y;
}

// How much of a pixel a line covers that is `gap` away from its middle.
fn line(gap: f32, half: f32, wide: f32) -> f32 {
  let seen = max(half, 0.6 * wide);
  return (1.0 - smoothstep(seen - 0.6 * wide, seen + 0.6 * wide, abs(gap))) * half / seen;
}

// The floor at p (metres in the garden), and how much of what is behind it is hidden. The four quarters
// have their own colours, so that copies can be told. In these coordinates all tiles are equally large.
fn floor_colour(p: vec2f, wide: vec2f) -> vec4f {
  let w = max(wide.x, wide.y);
  // Blurred where a pixel sees several quarters at once.
  let ew = clamp(p.x / max(w, 0.02), -1.0, 1.0) * 0.5 + 0.5;
  let ns = clamp(p.y / max(w, 0.02), -1.0, 1.0) * 0.5 + 0.5;
  let north = mix(vec3f(0.30, 0.42, 0.78), vec3f(0.86, 0.62, 0.30), ew);
  let south = mix(vec3f(0.70, 0.34, 0.48), vec3f(0.24, 0.62, 0.56), ew);
  let stone = mix(south, north, ns);
  let even = chequer(p, wide);
  let glass = P.scene.x < 1.5;
  var c = mix(select(stone * 0.42, stone * 0.12, glass), stone, even);
  var hidden = mix(select(1.0, 0.35, glass), 1.0, even);
  let r = length(p);
  let ring = line(r - 2.5 * max(round(r / 2.5), 1.0), 0.035, w);
  let edge = line(r - P.cam.w, 0.07, w);
  c = mix(mix(c, vec3f(0.55, 0.95, 0.6), ring), vec3f(1.0, 0.16, 0.1), edge);
  hidden = max(hidden, max(ring, edge));
  return vec4f(0.85 * c, hidden);
}

@group(0) @binding(3) var map_sampler: sampler;
@group(0) @binding(4) var ground_map: texture_2d<f32>;
@group(0) @binding(5) var cloud_map: texture_2d<f32>;
// Layers: height, water, lights at night.
@group(0) @binding(6) var layer_map: texture_2d_array<f32>;

// The Earth where its normal is n. `wide` is the angle on it that a pixel covers, `d` the way of the ray.
fn earth_colour(n: vec3f, d: vec3f, wide: f32) -> vec3f {
  let turn = P.more.x;
  let own = vec2f(cos(turn) * n.x - sin(turn) * n.y, sin(turn) * n.x + cos(turn) * n.y);
  let uv = vec2f(atan2(own.y, own.x) / TURN + 0.5, acos(clamp(n.z, -1.0, 1.0)) / PI);
  let level = log2(max(wide * f32(textureDimensions(ground_map).x) / TURN, 1.0));
  let day = textureSampleLevel(ground_map, map_sampler, uv, level).rgb;
  let cloud = textureSampleLevel(cloud_map, map_sampler, uv, level).r;
  let lights = textureSampleLevel(layer_map, map_sampler, uv, 2, level).r;
  // The sun is a lamp far off that only the Earth gets light from.
  let sun = normalize(vec3f(-0.75, -0.35, 0.55));
  let lit = max(dot(vec3f(own, n.z), sun), 0.0);
  var c = mix(day, vec3f(0.85), cloud) * (2.6 * lit + 0.16);
  c += vec3f(1.0, 0.68, 0.36) * lights * smoothstep(0.1, -0.1, dot(vec3f(own, n.z), sun)) * (1.0 - cloud);
  let rim = pow(1.0 - max(-dot(n, d), 0.0), 3.0);
  return c + vec3f(0.12, 0.28, 0.6) * rim * (0.15 + lit);
}
