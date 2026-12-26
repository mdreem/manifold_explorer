// ---- The thick flow ----
// Hot gas on both sides of the equator, down to the horizon. It is transparent as well, but fills
// space evenly enough to be added up at a few places per step.
var<private> haze: vec3f = vec3f(0.0);

fn synchrotron_rgb(ln_critical: f32) -> vec3f {
  let n = arrayLength(&synchrotron);
  let at = clamp((ln_critical - HUE_LO) / (HUE_HI - HUE_LO), 0.0, 1.0) * f32(n - 1u);
  let i = min(u32(at), n - 2u);
  return mix(synchrotron[i].rgb, synchrotron[i + 1u].rgb, at - f32(i));
}

// Adds the gas's light on a piece of a ray round q, `span` long in Mino time.
fn flow_piece(q: JetPoint, span: f32, kt: f32, kphi: f32) {
  let r = 1.0 / q.rho;
  let at = (log(r) - P.flow.y) * P.flow.z;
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
  let light = mix(flow_gas[i].light.x, flow_gas[i + 1u].light.x, w)
    * exp(-0.5 * high * high) * open * sigma * span;
  if (P.shift.x < 0.5) {
    haze += light * synchrotron_rgb(gas.z);
    return;
  }
  // Seen shifted by g the light keeps its shape, with its critical frequency times g.
  let c = synchrotron_rgb(gas.z + log(g));
  if (P.effects.y > 0.5) {
    haze += light * g * c;
  } else {
    let y = vec3f(0.2126, 0.7152, 0.0722);
    haze += light * c * min(dot(synchrotron_rgb(gas.z), y) / max(dot(c, y), 1e-12), 1e4);
  }
}
