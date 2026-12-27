// The thin disc, and the gas that falls from its inner edge.

// The row of the disc's table at radius r (discTable in src/cases/black-hole/scene.ts).
fn disc_row(r: f32) -> vec4f {
  let n = u32(P.disc.w);
  let u = clamp(log(r / P.disc.x) / log(P.disc.y / P.disc.x), 0.0, 1.0) * f32(n - 1u);
  let i = u32(floor(u));
  let j = min(i + 1u, n - 1u);
  return mix(disc_table[i], disc_table[j], u - f32(i));
}

// Light of a disc whose gas scatters it, against the same flux sent out evenly, at an angle with
// cosine mu from the upright: straight up you see deeper, hotter gas. Eddington's law for a grey
// atmosphere, as in KERRBB (Li, Zimmerman, Narayan & McClintock 2005, astro-ph/0411583, eq. D20).
fn limb_darkening(mu: f32) -> f32 {
  return 0.5 + 0.75 * mu;
}

// 4-velocity (t, r, φ), Kerr–Schild, of gas that falls from the ISCO and keeps the energy and angular
// momentum it had there (plungeVelocity in src/bh/plunge.ts). Regular on the horizon.
fn plunging(r: f32, a: f32) -> vec3f {
  let E = P.plunge.y;
  let k = P.plunge.z - a * E;
  let s = r * r + a * a;
  let ur = -sqrt(2.0 / (3.0 * P.plunge.x)) * pow(max(P.plunge.x / r - 1.0, 0.0), 1.5);
  let share = (r * r + k * k) / (E * s - a * P.plunge.z - r * r * ur);
  return vec3f((a * k + s * share) / (r * r) - ur, ur, (k + a * share) / (r * r));
}

// Whether a ray at radius r that will not get out again can still meet the thin disc.
fn gas_below(r: f32) -> bool {
  return P.disc.z > 0.5 && r > P.disc.x;
}

// The disc where a ray crosses the equator at xc (BL radius rc), for a photon with covariant
// p_t, angular momentum L_z = (x × p)_z, |p_z| and p_r (Kerr–Schild). Down to the ISCO the emitter
// is on a prograde Kepler orbit, u = u^t (1, −Ω y, Ω x, 0), so p·u = u^t (p_t + Ω L_z). Below, it
// falls. w = 0: no light there (gap). For streaks, `seen` is the Kerr–Schild angle there and the time
// against the camera's; the light returned is the mean.
fn disc_light(xc: vec3f, rc: f32, pt: f32, lz: f32, pz: f32, pr: f32, a: f32, seen: vec2f) -> vec4f {
  // The light's energy for the camera (1) over that for the gas.
  var g = 1.0;
  if (rc < P.plunge.x) {
    let u = plunging(rc, a);
    g = 1.0 / max(pt * u.x + pr * u.y + lz * u.z, 1e-3);
  } else {
    let omega = 1.0 / (pow(rc, 1.5) + a);
    let v = vec4f(1.0, -omega * xc.y, omega * xc.x, 0.0);
    let vl = lower(v, kerr_field(vec3f(xc.xy, 0.0), a));
    let norm = -dot(vl, v);
    if (norm > 0.0) {
      g = sqrt(norm) / max(pt + omega * lz, 1e-3 * sqrt(norm));
    }
  }
  // On the equator ∂_z has length 1 and is upright for the gas too, which stays in that plane.
  let even = P.disc.z < 1.5;
  let share = select(limb_darkening(min(pz * g, 1.0)), 1.0, even);
  let row = disc_row(rc);
  let t = row.x;
  let by = select(1.0, g, P.shift.x > 0.5);
  if (STREAKS && t > 1.0) {
    disc_spot = DiscSpot(vec3f(row.w, seen - row.zy), t, by, P.shift.y * share);
  }
  return vec4f(bb(by * t) * evened(t, by) * P.shift.y * share, select(0.0, 1.0, t > 1.0));
}
