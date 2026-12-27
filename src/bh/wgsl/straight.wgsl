// Rays without bending, for the switch "Light bending".

// The covariant momentum of light that passes x along the coordinate direction d with −p_t = pt, and
// (last) the affine length per length along d. That is 0 where no light can go that way: in the
// ergosphere all light is carried along, and none keeps to most directions of these coordinates.
struct Passing {
  p: vec4f,
  per_length: f32,
  time: f32, // time (Kerr–Schild) per length, negative: into the past
};
fn passing(x: vec3f, d: vec3f, pt: f32, a: f32) -> Passing {
  let fl = kerr_field(x, a);
  let q = dot(fl.l, d);
  let s = 1.0 - fl.f;
  let square = s * dot(d, d) + fl.f * q * q;
  if (square <= 0.0 || (s <= 0.0 && q <= 0.0)) {
    return Passing(vec4f(pt, 0.0, 0.0, 0.0), 0.0, 0.0);
  }
  // Two forms of one root of the quadratic equation: neither takes the difference of near equals.
  let root = sqrt(square);
  var kt = -(dot(d, d) + fl.f * q * q) / (fl.f * q + root);
  if (q < 0.0) {
    kt = (fl.f * q - root) / s;
  }
  let at = lower(vec4f(kt, d), fl);
  return Passing(at * (pt / at.x), at.x / pt, kt);
}

// The light of jets and flow along a straight line from x, up to the length `end`.
fn straight_glow(x: vec3f, d: vec3f, pt: f32, end: f32, a: f32) {
  var t = 0.0;
  var here = passing(x, d, pt, a);
  var q0 = jet_point(x, here.p, a);
  q0.t = -ks_ahead(1.0 / q0.rho, a);
  for (var i = 0; i < 400 && t < end; i++) {
    let step = min(min(0.06, 0.3 * wall_sine(q0.rho)) / q0.rho, end - t);
    let x1 = x + (t + step) * d;
    let next = passing(x1, d, pt, a);
    var q1 = jet_point(x1, next.p, a);
    let r = 1.0 / q1.rho;
    ray_time += 0.5 * step * (here.time + next.time);
    q1.t = ray_time - ks_ahead(r, a);
    let sigma = r * r + a * a * q1.c * q1.c;
    glow_piece(q0, q1, step * next.per_length / sigma, pt, x1.x * next.p.z - x1.y * next.p.y);
    if (r * P.jet_grid.z > 7.5 && dot(x1, d) > 0.0) {
      return;
    }
    t += step;
    q0 = q1;
    here = next;
  }
}

// The time (Kerr–Schild) of light at the length `end` of a straight line from x, against that at x.
fn straight_time(x: vec3f, d: vec3f, pt: f32, end: f32, a: f32) -> f32 {
  var sum = 0.0;
  for (var i = 0.5; i < 32.0; i += 1.0) {
    sum += passing(x + end * i / 32.0 * d, d, pt, a).time;
  }
  return sum * end / 32.0;
}

// Light that gravity does not bend: straight lines in these coordinates, from the camera in the
// direction d. What light goes through in energy stays as it is, so colours still shift.
fn trace_straight(x: vec3f, d: vec3f, pt: f32) -> Seen {
  let a = P.pos.w;
  let surface = P.body.y;
  let size = select(P.body.x, surface, surface > 0.0);
  // The horizon is an ellipsoid here, a sphere without spin. From inside there is nothing to hit.
  let axes = vec3f(vec2f(sqrt(size * size + a * a)), size);
  let o = x / axes;
  let w = d / axes;
  let along = dot(o, w);
  let c = dot(o, o) - 1.0;
  let root = along * along - dot(w, w) * c;
  var end = 1e9;
  if (c > 0.0 && along < 0.0 && root > 0.0) {
    end = c / (sqrt(root) - along);
  }
  let to_disc = -x.z / select(d.z, 1e-9, d.z == 0.0);
  if (P.disc.z > 0.5 && to_disc > 0.0 && to_disc < end) {
    let xc = vec3f((x + to_disc * d).xy, 0.0);
    let rc = bl_radius(xc, a);
    if (rc >= P.disc.x && rc <= P.disc.y) {
      // The light that passes here in this direction with the energy it has at the camera.
      let light = passing(xc, d, pt, a);
      if (light.per_length == 0.0) {
        return lit(vec3f(0.0));
      }
      let p = light.p;
      var when = vec2f(0.0);
      if (STREAKS) {
        when = vec2f(ks_angle(xc, rc, a), straight_time(x, d, pt, to_disc, a));
      }
      let seen = disc_light(xc, rc, pt, xc.x * p.z - xc.y * p.y, abs(p.w), dot(kerr_field(xc, a).l, p.yzw), a, when);
      if (seen.w > 0.5) {
        if (GLOWING) {
          straight_glow(x, d, pt, to_disc, a);
        }
        return lit(seen.rgb);
      }
    }
  }
  if (GLOWING) {
    straight_glow(x, d, pt, end, a);
  }
  if (end < 1e9) {
    if (surface > 0.0) {
      return lit(star_light(x + end * d, pt, a));
    }
    return lit(vec3f(0.0));
  }
  return sky_at(normalize(d));
}
