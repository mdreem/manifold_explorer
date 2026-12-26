// ---- The thick flow ----
// Hot gas on both sides of the equator, down to the horizon. It fills space evenly enough to be added
// up at a few places per step. It absorbs its own light and all from behind it: hardly any when the
// hole is fed slowly, nearly all when it is fed faster.
var<private> haze: vec3f = vec3f(0.0);

fn hue(ln_critical: f32) -> Hue {
  let n = arrayLength(&synchrotron);
  let at = clamp((ln_critical - HUE_LO) / (HUE_HI - HUE_LO), 0.0, 1.0) * f32(n - 1u);
  let i = min(u32(at), n - 2u);
  let w = at - f32(i);
  return Hue(mix(synchrotron[i].light, synchrotron[i + 1u].light, w),
    mix(synchrotron[i].absorbed, synchrotron[i + 1u].absorbed, w));
}

// Adds the gas's light on a piece of a ray round q, `span` long in Mino time.
fn flow_piece(q: JetPoint, span: f32, kt: f32, kphi: f32) {
  let r = 1.0 / q.rho;
  let at = (log(r) - P.flow.y) * P.flow.z;
  // (P.flow.w ends the table where its gas is dark.)
  if (at < 0.0 || at >= P.flow.w - 1.0) {
    return;
  }
  let i = u32(at);
  let w = at - f32(i);
  let gas = mix(flow_gas[i].gas, flow_gas[i + 1u].gas, w);
  let high = q.c / gas.w;
  // The jets' field keeps the gas out of the funnel round the axis.
  let open = smoothstep(0.0, FUNNEL_EDGE, wall_offset(q.rho, q.c, q.s2));
  if (abs(high) > 4.0 || open == 0.0) {
    return;
  }
  let a = P.pos.w;
  let s = r * r + a * a;
  let D = s - 2.0 * r;
  let sigma = r * r + a * a * q.c * q.c;
  let A = s * s - a * a * D * q.s2;
  let slip = gas.y - 2.0 * a * r / A;
  let ut = sqrt((1.0 + sigma / D * gas.x * gas.x)
    / max(sigma * D / A - A * q.s2 / sigma * slip * slip, 1e-7));
  // The light's energy for the camera (1) over that for the gas.
  let g = 1.0 / max(ut * (kt + gas.y * kphi) + gas.x * q.kr / D, 1e-3);
  let row = mix(flow_gas[i].light, flow_gas[i + 1u].light, w);
  let amount = exp(-0.5 * high * high) * open * sigma * span;
  // Seen shifted by g the light keeps its shape, with its critical frequency times g. For the gas the
  // light is shifted by 1/g, and its own way through it is longer by as much.
  let shift = select(1.0, g, P.shift.x > 0.5);
  let seen = hue(gas.z + log(shift));
  let depth = row.y * amount / shift * seen.absorbed.rgb;
  // What gets through the piece, and out of the piece itself, whose light starts evenly along it.
  var through: vec3f;
  var out: vec3f;
  if (max(depth.r, max(depth.g, depth.b)) < 0.1) {
    // As series, exact to 1e-5: most of the gas is as thin as this, and exp is dear.
    out = 1.0 - depth * (0.5 - depth * (1.0 / 6.0 - depth / 24.0));
    through = 1.0 - depth * out;
  } else {
    through = exp(-depth);
    out = (1.0 - through) / max(depth, vec3f(1e-3));
  }
  let light = row.x * amount * clear * out;
  clear *= through;
  if (P.effects.y > 0.5) {
    haze += light * shift * seen.light.rgb;
  } else {
    let y = vec3f(0.2126, 0.7152, 0.0722);
    let still = dot(hue(gas.z).light.rgb, y);
    haze += light * seen.light.rgb * min(still / max(dot(seen.light.rgb, y), 1e-12), 1e4);
  }
}
