// Rays round a hole without spin.

// Cubic Hermite interpolation of u over a step of length h, at offset s, from u and du/dφ.
fn hermite(a: vec2f, b: vec2f, h: f32, s: f32) -> f32 {
  let t = s / h;
  let t2 = t * t;
  let t3 = t2 * t;
  return (2.0 * t3 - 3.0 * t2 + 1.0) * a.x + (t3 - 2.0 * t2 + t) * h * a.y
    + (-2.0 * t3 + 3.0 * t2) * b.x + (t3 - t2) * h * b.y;
}

fn binet(s: vec2f) -> vec2f {
  return vec2f(s.y, s.x * (3.0 * s.x - 1.0));
}

// a = 0: spherical symmetry keeps every ray in the plane of the centre, the camera and its
// direction, and these coordinates are Schwarzschild's in space. So the orbit is the Binet
// equation u'' = −u + 3u² in u = 1/r against the angle φ swept from the camera: two numbers
// per step instead of a 3D state, steps of a fixed angle, and an exact asymptote at the end.
fn trace_schwarzschild(x0: vec3f, p: vec4f) -> Seen {
  let r0 = length(x0);
  let n0 = x0 / r0;
  let d0 = deriv0(x0, p).dx;
  let lvec = cross(x0, p.yzw);
  let L = length(lvec);
  let surface = P.body.y;
  let radial = dot(n0, d0);
  let tan = d0 - radial * n0;
  if (length(tan) < 1e-6 * length(d0)) {
    // Straight in or out.
    if (radial > 0.0) {
      return sky_at(n0);
    }
    if (surface > 0.0) {
      return lit(star_light(surface * n0, p.x, 0.0));
    }
    return lit(vec3f(0.0));
  }
  let t = normalize(tan);
  // u and du/dφ = −(dr/dλ)/L, as dφ/dλ = L/r².
  var s = vec2f(1.0 / r0, -radial / L);
  var phi = 0.0;
  // The same ray in Mino time, φ / L, for the light's travel time.
  let c = MinoC(0.0, -p.x, lvec.z, L * L, L * L, 0.0);
  if (STREAKS) {
    start_time(c, vec2f(s.x, s.y * L), 0.0);
  }
  // Past here, heading out, the rest of the bend is under a pixel and the disc is behind.
  var u_stop = min(1.0 / BINET_R, 0.25 / r0);
  if (P.disc.z > 0.5) {
    u_stop = min(u_stop, 1.0 / (1.02 * P.disc.y));
  }
  let u_surf = select(0.5 / 1.01, 1.0 / surface, surface > 0.0);
  // The equator crosses the orbit plane where cos φ n0.z + sin φ t.z = 0.
  let phi_eq = atan2(-n0.z, t.z);
  let max_steps = i32(P.steps.x);
  for (var i = 0; i < max_steps; i++) {
    if (s.x < u_stop && s.y < 0.0) {
      // Straight on from here: u = sin(φ∞ − φ)/b.
      let pf = phi + atan2(s.x, -s.y);
      return sky_at(cos(pf) * n0 + sin(pf) * t);
    }
    if (surface == 0.0 && s.x > 1.0 / 3.0 && s.y > 0.0 && !gas_below(1.0 / s.x)) {
      // Inside the photon sphere and heading in: never gets back out.
      return lit(vec3f(0.0));
    }
    let h = finer() * min(BINET_H, BINET_U * s.x / max(abs(s.y), 1e-6));
    let k1 = binet(s);
    let k2 = binet(s + 0.5 * h * k1);
    let k3 = binet(s + 0.5 * h * k2);
    let k4 = binet(s + h * k3);
    let sn = s + (h / 6.0) * (k1 + 2.0 * k2 + 2.0 * k3 + k4);
    var w = vec4f(0.0);
    if (STREAKS) {
      let half = vec2f(hermite(s, sn, h, 0.5 * h), herm(s.y, k1.y, sn.y, binet(sn).y, h, 0.5) * L);
      w = pass_time(c, h / L, vec3f(max(half.x, 1e-6), half.y, 0.0), vec3f(max(sn.x, 1e-6), sn.y * L, 0.0));
    }
    // Where u reaches the surface (or the horizon) within this step, linearly; else past it.
    let hit = sn.x >= u_surf;
    let ph = phi + h * select(2.0, clamp((u_surf - s.x) / (sn.x - s.x), 0.0, 1.0), hit);
    if (P.disc.z > 0.5) {
      // The next equator crossing at or after φ (at most one per step, as h < π).
      let pc = phi_eq + ceil((phi - phi_eq) / PI_F) * PI_F;
      if (pc <= min(phi + h, ph)) {
        let uc = hermite(s, sn, h, pc - phi);
        let rc = 1.0 / uc;
        if (uc > 0.0 && rc >= P.disc.x && rc <= P.disc.y) {
          let xc = rc * (cos(pc) * n0 + sin(pc) * t);
          // dr/dλ = −L u′, and from it p_r in Kerr–Schild coordinates.
          let du = (hermite(s, sn, h, pc - phi + 0.01) - hermite(s, sn, h, pc - phi - 0.01)) / 0.02;
          let pr = (-L * du * rc - 2.0 * p.x) / max(rc - 2.0, 1e-3);
          var when = vec2f(0.0);
          if (STREAKS) {
            when = vec2f(atan2(xc.y, xc.x), time_at(c, w, h / L, (pc - phi) / h, vec2f(uc, du * L)));
          }
          let d = disc_light(xc, rc, p.x, lvec.z, length(lvec.xy) / rc, pr, 0.0, when);
          if (d.w > 0.5) {
            return lit(d.rgb);
          }
        }
      }
    }
    if (hit) {
      if (surface == 0.0) {
        return lit(vec3f(0.0));
      }
      return lit(star_light(surface * (cos(ph) * n0 + sin(ph) * t), p.x, 0.0));
    }
    s = sn;
    phi += h;
  }
  // Out of steps: winding on the photon sphere.
  return lit(vec3f(0.0));
}
