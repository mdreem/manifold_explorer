// What a ray ends on: the sky, a star's surface, or black. And from light to the screen.

// What a ray ends on: light of colour `c`, or, where `d` is not zero, the sky in direction d.
// The sky is coloured last, in fs, once neighbouring pixels' directions can be compared.
struct Seen {
  c: vec3f,
  d: vec3f,
};

fn lit(c: vec3f) -> Seen {
  return Seen(c, vec3f(0.0));
}

fn sky_at(d: vec3f) -> Seen {
  return Seen(vec3f(0.0), d);
}

fn grid(d: vec3f) -> vec3f {
  let theta = acos(clamp(d.z, -1.0, 1.0));
  let phi = atan2(d.y, d.x);
  let cu = floor(phi / (3.14159265 / 12.0));
  let cv = floor(theta / (3.14159265 / 12.0));
  let checker = (i32(cu) + i32(cv)) & 1;
  let base = select(vec3f(0.08, 0.1, 0.16), vec3f(0.25, 0.3, 0.42), checker == 1);
  // Mark the +x direction (away from the hole on the start axis) and the poles.
  var c = base;
  if (d.z > 0.985) { c = vec3f(0.6, 0.2, 0.2); }
  if (d.z < -0.985) { c = vec3f(0.2, 0.6, 0.2); }
  return c;
}

// What light of temperature t, shifted by g, has to be multiplied by: 1, or what takes back the
// change in brightness and leaves that in colour.
fn evened(t: f32, g: f32) -> f32 {
  if (P.effects.y > 0.5) {
    return 1.0;
  }
  let y = vec3f(0.2126, 0.7152, 0.0722);
  return dot(bb(t), y) / max(dot(bb(g * t), y), 1e-20);
}

// The sky in direction d, whose light arrives shifted by g; dx and dy are the ray differentials
// (see render/stars), and `pixel` the angle a pixel covers there without lensing. The grid stays unshifted so it stays readable; it still shows aberration.
fn sky(d: vec3f, dx: vec3f, dy: vec3f, pixel: f32, g: f32) -> vec3f {
  if (P.steps.w == 1.0) {
    return grid(d) * P.shift.w;
  }
  if (P.steps.w == 2.0) {
    return real_stars(d, dx, dy, pixel, g, P.effects.y > 0.5) * P.shift.w;
  }
  // A faint band, like the Milky Way, along a tilted great circle.
  let band = exp(-pow(dot(d, normalize(vec3f(0.3, 1.0, 0.4))) / 0.18, 2.0));
  let grain = hash3(floor(d * 300.0)).x;
  let milky = shift_rgb(vec3f(0.55, 0.5, 0.45), g) * band * (0.012 + 0.012 * grain);
  return (stars(d, dx, dy, pixel, g, 520.0, 0.12, 3.0) + milky) * P.shift.w * evened(6500.0, g);
}

fn shade(c: vec3f) -> vec4f {
  let mapped = vec3f(1.0) - exp(-c * P.body.w);
  return vec4f(pow(mapped, vec3f(1.0 / 2.2)), 1.0);
}

// A static star's surface at x: light leaves it with energy p_t·u^t, u = ∂_t / √(1 − f).
fn star_light(x: vec3f, pt: f32, a: f32) -> vec3f {
  let fl = kerr_field(x, a);
  let e_em = pt / sqrt(max(1.0 - fl.f, 1e-4));
  let g = select(1.0, 1.0 / max(e_em, 1e-3), P.shift.x > 0.5);
  let lat = floor(atan2(x.z, length(x.xy)) / 0.3);
  let lon = floor(atan2(x.y, x.x) / 0.3);
  let shade_k = select(0.55, 1.0, ((i32(lat) + i32(lon)) & 1) == 0);
  return bb(g * P.body.z) * P.shift.z * shade_k * evened(P.body.z, g);
}
