// Reading the ray table: everything between a pixel's angle α and what its ray meets. Needs
// `table` as build.wgsl fills it. Apart from the view, src/wormhole/table.gpu.test.ts runs these
// functions against exact rays.

// The table entry at or below α, and how far α is towards the next one (0 to 1).
fn cell(alpha: f32) -> vec2f {
  let count = P.trace.w;
  let u = alpha / PI * (count - 1.0);
  let i0 = clamp(floor(u), 0.0, count - 2.0);
  return vec2f(i0, u - i0);
}

// Where the ray at α ends: its sky angle, its side (0: trapped), and how fast the sky angle
// turns with α.
fn sky_angle(alpha: f32) -> vec3f {
  let at = cell(alpha);
  let i0 = u32(at.x);
  let a = table[3u * i0];
  let b = table[3u * i0 + 3u];
  if (a.y == b.y) {
    return vec3f(mix(a.x, b.x, at.y), a.y, (b.x - a.x) / (PI / (P.trace.w - 1.0)));
  }
  // The two entries end on different skies (the rim of the throat). The angle turns without
  // bound there: the mean of the sky.
  return vec3f(select(b.xy, a.xy, at.y < 0.5), 1e3);
}

// How many times the ray at α passes the object's shell.
fn passes(alpha: f32) -> u32 {
  let at = cell(alpha);
  let i0 = u32(at.x);
  return u32(select(table[3u * i0 + 3u].z, table[3u * i0].z, at.y < 0.5));
}

// Pass i (1 or 2) of the ray at α: interpolated where both neighbours have it, else the nearer
// one's.
fn pass_by(alpha: f32, i: u32) -> vec4f {
  let at = cell(alpha);
  let i0 = u32(at.x);
  let both = min(table[3u * i0].z, table[3u * i0 + 3u].z) >= f32(i);
  let f = select(step(0.5, at.y), at.y, both);
  return mix(table[3u * i0 + i], table[3u * i0 + 3u + i], f);
}

// A straight line past the object, in units of its radius R and about its centre: its closest
// point q, its unit direction w away from the camera, and where the camera is along it, from q.
struct Line {
  q: vec3f,
  w: vec3f,
  start: f32,
};

// How far round the centre a pass of the ray is from the planet, and how many whole turns to take off
// for that.
fn turn_from(ray: vec4f, n: vec3f, t: vec3f) -> vec2f {
  let turn = ray.x - atan2(dot(P.obj.xyz, t), dot(P.obj.xyz, n));
  let laps = round(turn / (2.0 * PI));
  return vec2f(turn - 2.0 * PI * laps, laps);
}

// Whether pass i shows the planet as the ray's other pass does, which comes closer to it. From further
// out than the planet, a ray crosses its shell on the way in and on the way out: that is one straight
// line past the planet, not two.
fn seen_better(alpha: f32, i: u32, n: vec3f, t: vec3f) -> bool {
  if (passes(alpha) < 2u) {
    return false;
  }
  let a = turn_from(pass_by(alpha, 1u), n, t);
  let b = turn_from(pass_by(alpha, 2u), n, t);
  return a.y == b.y && select(abs(a.x) <= abs(b.x), abs(b.x) < abs(a.x), i == 1u);
}

// The object: a small planet of radius R centred on the shell ℓ = ℓ_obj in direction m. `ray`
// is one pass of the ray by that shell, a straight line in the unrolled cone (see `cone` and
// `straighten`). Returns that line as the object sees it.
fn line_past(ray: vec4f, n: vec3f, t: vec3f) -> Line {
  let m = P.obj.xyz;
  let k = cone();
  // The planet's centre: its height above the ray's plane, and its angle φ in that plane, on
  // the same turn about the centre as the ray.
  let axis = cross(n, t);
  let lift = dot(m, axis);
  let r = k.x * k.y;
  let turn = turn_from(ray, n, t).x;
  // On the far side of the centre the line would reach the planet through the throat: it does not. Nor
  // does a ray meet a planet at right angles to its plane.
  if (abs(k.x * turn) > 0.5 * PI || abs(lift) > 0.99999) {
    return Line(vec3f(1e6, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), 0.0);
  }
  // In the plane, x is the direction from the apex to the planet and y that of increasing φ.
  let heading = ray.y - k.x * (ray.x - turn);
  let w = vec2f(cos(heading), sin(heading));
  let centre = vec2f(k.y - r * (1.0 - sqrt(max(1.0 - lift * lift, 0.0))), 0.0);
  let foot = ray.z * vec2f(w.y, -w.x) - centre;
  let along = dot(foot, w);
  let q = foot - along * w;
  let radial = normalize(m - lift * axis);
  let side = cross(axis, radial);
  return Line(
    (q.x * radial + q.y * side - r * lift * axis) / P.obj.w,
    w.x * radial + w.y * side,
    (ray.w + along) / P.obj.w,
  );
}

// Where along the line it enters the ball, or 1e6 if it misses it or enters behind the camera.
fn entry_to(line: Line) -> f32 {
  let d2 = dot(line.q, line.q);
  if (d2 > 1.0) {
    return 1e6;
  }
  let s = -sqrt(1.0 - d2);
  return select(1e6, s, s >= line.start);
}

// The outward normal where a pass of the ray hits the object and 1 in w, or 0 in w on a miss.
fn strike(ray: vec4f, n: vec3f, t: vec3f) -> vec4f {
  let line = line_past(ray, n, t);
  let s = entry_to(line);
  if (s == 1e6) {
    return vec4f(0.0);
  }
  return vec4f(line.q + s * line.w, 1.0);
}
