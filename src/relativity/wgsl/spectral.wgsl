// The colours and brightness of shifted sunlight, from the table of src/relativity/spectrum.ts.
// The shader that includes this declares `shifts` and `moving_shifts`, both texture_2d<f32>, and
// `shifts_sampler`.

const SHIFT_LOG_MIN = -SHIFT_LOG_MAX;
const LUMINANCE = vec3f(0.2126, 0.7152, 0.0722);

// Colours are painted and lit as shown on the screen; light adds up in linear units.
fn to_linear(c: vec3f) -> vec3f {
  return pow(max(c, vec3f(0.0)), vec3f(2.2));
}

// Linear light to the screen. Up to 60 % it is shown as it is; brighter light runs into white the
// way it does on film, keeping its hue at first.
fn to_screen(light: vec3f) -> vec3f {
  let knee = 0.6;
  let c = max(light, vec3f(0.0));
  let m = max(max(c.r, max(c.g, c.b)), 1e-20);
  let t = select(knee + (1.0 - knee) * (1.0 - exp(-(m - knee) / (1.0 - knee))), m, m < knee);
  let burnt = 1.0 - exp(-max(m - 1.0, 0.0) / 8.0);
  return pow(mix(c * (t / m), vec3f(t), burnt), vec3f(1.0 / 2.2));
}

// Light in the five bands (rgb, and infrared and ultraviolet in `beyond`), and `blue` of the
// blue of the sky, shifted by d. `beaming` 0 leaves out the change in brightness.
fn shifted_light(rgb: vec3f, beyond: vec2f, blue: f32, d: f32, beaming: f32) -> vec3f {
  let u = shift_place(d);
  let r = shift_row(u, 0.0);
  let g = shift_row(u, 1.0);
  let b = shift_row(u, 2.0);
  let uv = shift_row(u, 3.0);
  var out = r.rgb * rgb.r + g.rgb * rgb.g + b.rgb * rgb.b;
  out += vec3f(g.a, b.a, uv.a) * beyond.x + uv.rgb * beyond.y;
  if (blue > 0.0) {
    out += shift_row(u, 4.0).rgb * blue;
  }
  return max(out, vec3f(0.0)) * exp(beaming * r.a);
}

// Light that has been shifted twice: by `got` when it reached a surface that moves, and by d when
// it left that surface for the eye. `beam` is the light's own shift of irradiance per wavelength
// beyond the cube of `got`, which is what a beam has.
fn moving_light(rgb: vec3f, beyond: vec2f, d: f32, got: f32, beam: f32, beaming: f32) -> vec3f {
  let both = clamp((log(d * got) - SHIFT_LOG_MIN) / (SHIFT_LOG_MAX - SHIFT_LOG_MIN), 0.0, 1.0);
  let u = (both * (MOVING_STEPS - 1.0) + 0.5) / MOVING_STEPS;
  let way_in = clamp(0.5 + 0.5 * log(got) / MOVING_IN_LOG_MAX, 0.0, 1.0);
  let v = way_in * (MOVING_IN_STEPS - 1.0) + 0.5;
  let r = moving_row(u, v, 0.0);
  let g = moving_row(u, v, 1.0);
  let b = moving_row(u, v, 2.0);
  let uv = moving_row(u, v, 3.0);
  let out = r.rgb * rgb.r + g.rgb * rgb.g + b.rgb * rgb.b + vec3f(g.a, b.a, uv.a) * beyond.x +
    uv.rgb * beyond.y;
  return max(out, vec3f(0.0)) * exp(beaming * r.a) * select(1.0, beam, beaming > 0.5);
}

fn moving_row(u: f32, v: f32, row: f32) -> vec4f {
  let at = vec2f(u, (row * MOVING_IN_STEPS + v) / (4.0 * MOVING_IN_STEPS));
  return textureSampleLevel(moving_shifts, shifts_sampler, at, 0.0);
}

// What the light from all around looks like against sunlight of the same brightness at rest, both
// shifted by d: bluer, and much fainter in the infrared. Part of it comes from walls and ground in
// the sun, and has the sun's colour.
const SHARE_OF_SKY = 0.6;
fn skylight_colour(d: f32) -> vec3f {
  return mix(vec3f(1.0), shift_row(shift_place(d), 6.0).rgb, SHARE_OF_SKY);
}

// The light that things give off by themselves because they are warm, in the same units: `warmth` is
// their temperature over WARM (src/relativity/spectrum.ts). Shifted light of a warm body is the
// light of a warmer one. Below D = 2.5 it is less than a millionth of daylight.
fn heat_light(warmth: f32, d: f32, beaming: f32) -> vec3f {
  if (d < 2.5) {
    return vec3f(0.0);
  }
  let row = shift_row(shift_place(d * warmth), 5.0);
  var white = row.a;
  if (beaming < 0.5) {
    white -= shift_row(shift_place(d), 0.0).a;
  }
  return max(row.rgb, vec3f(0.0)) * exp(white);
}

// Where the shift d is in the table.
fn shift_place(d: f32) -> f32 {
  let at = clamp((log(d) - SHIFT_LOG_MIN) / (SHIFT_LOG_MAX - SHIFT_LOG_MIN), 0.0, 1.0);
  return (at * (SHIFT_STEPS - 1.0) + 0.5) / SHIFT_STEPS;
}

fn shift_row(u: f32, row: f32) -> vec4f {
  return textureSampleLevel(shifts, shifts_sampler, vec2f(u, (row + 0.5) / SHIFT_ROWS), 0.0);
}

fn lobe(l: f32, mu: f32, s1: f32, s2: f32) -> f32 {
  let t = (l - mu) / select(s2, s1, l < mu);
  return exp(-0.5 * t * t);
}

// Light of a single wavelength (nm), as from a coloured lamp: the same curves as in
// src/bh/blackbody.ts. Colours too pure for the screen are mixed with just enough white.
fn pure_light(l: f32) -> vec3f {
  let x = 1.056 * lobe(l, 599.8, 37.9, 31.0) + 0.362 * lobe(l, 442.0, 16.0, 26.7) -
    0.065 * lobe(l, 501.1, 20.4, 26.2);
  let y = 0.821 * lobe(l, 568.8, 46.9, 40.5) + 0.286 * lobe(l, 530.9, 16.3, 31.1);
  let z = 1.217 * lobe(l, 437.0, 11.8, 36.0) + 0.681 * lobe(l, 459.0, 26.0, 13.8);
  let c = vec3f(
    3.2406 * x - 1.5372 * y - 0.4986 * z,
    -0.9689 * x + 1.8758 * y + 0.0415 * z,
    0.0557 * x - 0.204 * y + 1.057 * z,
  );
  return c - min(min(c.r, min(c.g, c.b)), 0.0);
}
