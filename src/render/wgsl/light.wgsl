// Black-body colour and relativistic shifts of light, shared by the ray tracers. The shader
// that includes this declares `blackbody: array<vec4f>`, the table of src/bh/blackbody.ts.
//
// Light from a black body at temperature T, shifted in frequency by g = ν_seen / ν_emitted
// (Doppler, gravitational, or both), is black-body light at g·T: one table covers colour and
// brightness together, including relativistic beaming (bolometric brightness ∝ g⁴).

const BB_MIN_T = 500.0;
const BB_MAX_T = 100000.0;

// Linear sRGB of black-body light at t kelvin. Past the table's ends the visible light
// follows Wien's tail below (∝ e^(−hc/λkT) at λ ≈ 550 nm) and Rayleigh–Jeans above (∝ T).
fn bb(t: f32) -> vec3f {
  let tc = clamp(t, BB_MIN_T, BB_MAX_T);
  let u = (log(tc) - log(BB_MIN_T)) / (log(BB_MAX_T) - log(BB_MIN_T)) * 255.0;
  let i = u32(floor(u));
  let j = min(i + 1u, 255u);
  var c = mix(blackbody[i].rgb, blackbody[j].rgb, u - f32(i));
  if (t < BB_MIN_T) {
    c *= exp(-26160.0 * (1.0 / max(t, 1.0) - 1.0 / BB_MIN_T));
  } else if (t > BB_MAX_T) {
    c *= t / BB_MAX_T;
  }
  return c;
}

// A colour shifted by g as if it were thermal light of about 6500 K: the identity at g = 1,
// redder and dimmer below, bluer and much brighter above. For skies painted in plain RGB.
fn shift_rgb(c: vec3f, g: f32) -> vec3f {
  return c * bb(6500.0 * g) / max(bb(6500.0), vec3f(1e-6));
}

// The same for worlds shown without an exposure of their own: full hue, but the change in
// brightness only as its eighth root. It spans many powers of ten at high speed, and a screen
// would show nothing but white ahead and black behind. The identity at g = 1.
fn shift_display(c: vec3f, g: f32) -> vec3f {
  let s = bb(6500.0 * g) / max(bb(6500.0), vec3f(1e-6));
  let y = shift_luminance(s);
  return c * s * pow(y, -7.0 / 8.0);
}

fn shift_luminance(s: vec3f) -> f32 {
  return max(dot(s, vec3f(0.2126, 0.7152, 0.0722)), 1e-12);
}

// The same for a colour that is already as the screen wants it (sRGB, about light^(1/2.2)): the hue
// is a ratio of light, so it goes through the same curve. The brightness on the screen changes
// by the eighth root as above.
fn shift_encoded(c: vec3f, g: f32) -> vec3f {
  let s = bb(6500.0 * g) / max(bb(6500.0), vec3f(1e-6));
  let y = shift_luminance(s);
  return c * pow(max(s / y, vec3f(0.0)), vec3f(1.0 / 2.2)) * pow(y, 1.0 / 8.0);
}

// What light of a black body at t, shifted by g, is multiplied by to leave only the eighth root of its
// change in brightness, or, where that is wanted, the `whole` of it.
fn toned(t: f32, g: f32, whole: bool) -> f32 {
  if (whole) {
    return 1.0;
  }
  let y = shift_luminance(bb(g * t)) / shift_luminance(bb(t));
  return pow(y, -7.0 / 8.0);
}

// A colour shifted by g, with the same choice.
fn shifted(c: vec3f, g: f32, whole: bool) -> vec3f {
  if (whole) {
    return shift_rgb(c, g);
  }
  return shift_display(c, g);
}
