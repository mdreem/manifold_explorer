// ---- The thick flow ----
// Hot gas on both sides of the equator, down to the horizon. It fills space evenly enough to be added
// up at a few places per step. It absorbs its own light and all from behind it: hardly any when the
// hole is fed slowly, nearly all when it is fed faster.
var<private> haze: vec3f = vec3f(0.0);

fn synchrotron_rgb(ln_critical: f32) -> vec3f {
  let n = arrayLength(&synchrotron);
  let at = clamp((ln_critical - HUE_LO) / (HUE_HI - HUE_LO), 0.0, 1.0) * f32(n - 1u);
  let i = min(u32(at), n - 2u);
  return mix(synchrotron[i].rgb, synchrotron[i + 1u].rgb, at - f32(i));
}

// Frequencies (Hz) that stand for red, green and blue: 610, 550 and 465 nm.
const RGB_HZ: vec3f = vec3f(4.915e14, 5.451e14, 6.447e14);

// I(x) / x of electrons with a temperature (thermalSynchrotron in src/bh/flow.ts), x = ν / ν_c.
fn absorbed(x: vec3f) -> vec3f {
  let q = pow(x, vec3f(-1.0 / 3.0));
  return 2.5651 * (1.0 + 1.92 * q + 0.9977 * q * q) * exp(-1.8899 / q) / x;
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
  let row = mix(flow_gas[i].light, flow_gas[i + 1u].light, w);
  let amount = exp(-0.5 * high * high) * open * sigma * span;
  // The gas sees the light shifted by 1/g, and its own way through it is longer by as much.
  let shift = select(1.0, g, P.shift.x > 0.5);
  let depth = row.y * amount / shift * absorbed(RGB_HZ / (shift * exp(gas.z)));
  let through = exp(-depth);
  // What gets out of the piece itself, whose light starts evenly along it.
  let light = row.x * amount * clear * select(1.0 - 0.5 * depth, (1.0 - through) / depth, depth > vec3f(1e-3));
  clear *= through;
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
