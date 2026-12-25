// The colours and brightness of shifted sunlight, from the table of src/relativity/spectrum.ts.
// The shader that includes this declares `shifts: array<vec4f>`.

const SHIFT_LOG_MIN = -SHIFT_LOG_MAX;
const SHIFT_COLUMNS = 6u;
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
  let at = clamp((log(d) - SHIFT_LOG_MIN) / (SHIFT_LOG_MAX - SHIFT_LOG_MIN), 0.0, 1.0) *
    f32(SHIFT_STEPS - 1u);
  let i = min(u32(at), SHIFT_STEPS - 2u);
  let f = at - f32(i);
  let a = i * SHIFT_COLUMNS;
  let b = a + SHIFT_COLUMNS;
  var out = mix(shifts[a].rgb, shifts[b].rgb, f) * rgb.r;
  out += mix(shifts[a + 1u].rgb, shifts[b + 1u].rgb, f) * rgb.g;
  out += mix(shifts[a + 2u].rgb, shifts[b + 2u].rgb, f) * rgb.b;
  out += mix(shifts[a + 3u].rgb, shifts[b + 3u].rgb, f) * beyond.x;
  out += mix(shifts[a + 4u].rgb, shifts[b + 4u].rgb, f) * beyond.y;
  out += mix(shifts[a + 5u].rgb, shifts[b + 5u].rgb, f) * blue;
  return max(out, vec3f(0.0)) * exp(beaming * mix(shifts[a].w, shifts[b].w, f));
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
