// The light of jets and thick flow along the steps of the tracer in mino.wgsl.

// A step of the Mino tracer, as the cubics through its ends.
struct MinoStep {
  s: MinoS,
  d: MinoS,
  sn: MinoS,
  dn: MinoS,
  h: f32,
  // For the knots: the slow part of the time (see knots.wgsl) at the ends, and its slope.
  w0: vec2f,
  w1: vec2f,
};

fn step_rho(j: ptr<function, MinoStep>, t: f32) -> f32 {
  return max(herm((*j).s.rho.x, (*j).s.rho.y, (*j).sn.rho.x, (*j).sn.rho.y, (*j).h, t), 1e-6);
}

fn step_m(j: ptr<function, MinoStep>, t: f32) -> vec3f {
  let t2 = t * t;
  let t3 = t2 * t;
  return (2.0 * t3 - 3.0 * t2 + 1.0) * (*j).s.m + (t3 - 2.0 * t2 + t) * (*j).h * (*j).s.v
    + (3.0 * t2 - 2.0 * t3) * (*j).sn.m + (t3 - t2) * (*j).h * (*j).sn.v;
}

fn step_offset(j: ptr<function, MinoStep>, t: f32) -> f32 {
  let m = step_m(j, t);
  return wall_offset(step_rho(j, t), m.z, dot(m.xy, m.xy));
}

// What a point of a step has for the jets and the flow.
fn step_point(j: ptr<function, MinoStep>, t: f32) -> JetPoint {
  let m = step_m(j, t);
  let h = (*j).h;
  var q: JetPoint;
  q.rho = step_rho(j, t);
  q.c = m.z;
  q.s2 = dot(m.xy, m.xy);
  q.kr = -herm((*j).s.rho.y, (*j).d.rho.y, (*j).sn.rho.y, (*j).dn.rho.y, h, t) / (q.rho * q.rho);
  q.vz = herm((*j).s.v.z, (*j).d.v.z, (*j).sn.v.z, (*j).dn.v.z, h, t);
  return q;
}

// Adds the time and the azimuth, which only knots need.
fn step_when(c: MinoC, j: ptr<function, MinoStep>, t: f32, seen: JetPoint) -> JetPoint {
  let m = step_m(j, t);
  let h = (*j).h;
  var q = seen;
  let slope = herm((*j).s.rho.y, (*j).d.rho.y, (*j).sn.rho.y, (*j).dn.rho.y, h, t);
  q.t = herm((*j).w0.x, (*j).w0.y, (*j).w1.x, (*j).w1.y, h, t) + far_time(c, vec2f(q.rho, slope));
  q.phi = atan2(m.y, m.x) + herm((*j).s.psi, (*j).d.psi, (*j).sn.psi, (*j).dn.psi, h, t);
  return q;
}

// The thick flow's light on the part of a step that is `part` long from `start` on.
fn mino_flow(c: MinoC, j: ptr<function, MinoStep>, start: f32, part: f32) {
  if (FLOW) {
    let piece = part / f32(FLOW_PIECES);
    for (var i = 0; i < FLOW_PIECES; i++) {
      let t = start + (f32(i) + 0.5) * piece;
      if (step_rho(j, t) > P.jet_grid.w) {
        flow_piece(step_point(j, t), piece * (*j).h, -c.E, c.L);
      }
    }
  }
}

// The light of jets and flow on the part [0, end] of a step. For the jets, a look at a few places tells whether the wall is
// near; only there does the ray get cut into finer pieces.
fn mino_glow(c: MinoC, s: MinoS, d: MinoS, sn: MinoS, dn: MinoS, h: f32, end: f32) {
  var j = MinoStep(s, d, sn, dn, h, vec2f(0.0), vec2f(0.0));
  if (KNOTS) {
    // Simpson's rule for the slow part of the time.
    let mid = step_m(&j, 0.5);
    let slope = herm(s.rho.y, d.rho.y, sn.rho.y, dn.rho.y, h, 0.5);
    let r0 = ray_rate;
    let r1 = slow_time_rate(c, vec2f(step_rho(&j, 0.5), slope), mid.z);
    let r2 = slow_time_rate(c, sn.rho, sn.m.z);
    j.w0 = vec2f(ray_time, r0);
    ray_time += h / 6.0 * (r0 + 4.0 * r1 + r2);
    j.w1 = vec2f(ray_time, r2);
    ray_rate = r2;
  }
  // In turns, as the gas dims the jets behind it.
  let part = end / f32(JET_LOOKS);
  let pieces = select(JET_PIECES, JET_PIECES_FAR, P.jet_grid.z < 0.01);
  let piece = part / f32(pieces);
  var y0 = step_offset(&j, 0.0);
  for (var i = 0; i < JET_LOOKS; i++) {
    let start = part * f32(i);
    mino_flow(c, &j, start, part);
    if (!JETS) {
      continue;
    }
    let y1 = step_offset(&j, start + part);
    if (min(y0, y1) < JET_NEAR && max(y0, y1) > -JET_NEAR) {
      var a = y0;
      for (var n = 0; n < pieces; n++) {
        let t0 = start + piece * f32(n);
        var b = y1;
        if (n + 1 < pieces) {
          b = step_offset(&j, t0 + piece);
        }
        let on = sheath(a, b);
        if (on.x > 0.0) {
          var q = step_point(&j, t0 + on.y * piece);
          if (KNOTS) {
            q = step_when(c, &j, t0 + on.y * piece, q);
          }
          glow += on.x * piece * h * jet_light(q, -c.E, c.L) * clear;
        }
        a = b;
      }
    }
    y0 = y1;
  }
}
