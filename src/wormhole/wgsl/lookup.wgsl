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

// The object: a small planet of radius R centred on the shell ℓ = ℓ_obj in direction m. `ray`
// is one pass of the ray by that shell, a straight line in the unrolled cone (see `cone` and
// `straighten`), hit here against a ball. Returns the outward normal where it hits and 1 in w,
// or 0 in w on a miss.
fn strike(ray: vec4f, n: vec3f, t: vec3f) -> vec4f {
  let m = P.obj.xyz;
  let big = P.obj.w;
  let k = cone();
  // The planet's centre: its height above the ray's plane, and its angle φ in that plane, on
  // the same turn about the centre as the ray.
  let axis = cross(n, t);
  let lift = dot(m, axis);
  let r = k.x * k.y;
  let height = r * lift;
  if (abs(height) > big) {
    return vec4f(0.0);
  }
  var turn = ray.x - atan2(dot(m, t), dot(m, n));
  turn -= 2.0 * PI * round(turn / (2.0 * PI));
  // On the far side of the centre the line would reach the planet through the throat: it does not.
  if (abs(k.x * turn) > 0.5 * PI) {
    return vec4f(0.0);
  }
  // In the plane, x is the direction from the apex to the planet and y that of increasing φ.
  let heading = ray.y - k.x * (ray.x - turn);
  let w = vec2f(cos(heading), sin(heading));
  let centre = vec2f(k.y - r * (1.0 - sqrt(1.0 - lift * lift)), 0.0);
  let foot = ray.z * vec2f(w.y, -w.x) - centre;
  let along = dot(foot, w);
  let d2 = dot(foot, foot) - along * along + height * height;
  if (d2 > big * big) {
    return vec4f(0.0);
  }
  let s = -along - sqrt(big * big - d2);
  if (s < ray.w) {
    return vec4f(0.0);  // behind the camera
  }
  let at = (foot + s * w) / big;
  let radial = normalize(m - lift * axis);
  let nrm = at.x * radial + at.y * cross(axis, radial) - (height / big) * axis;
  return vec4f(nrm, 1.0);
}
