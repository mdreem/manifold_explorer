#include "curved/scene"

// A clear sky with the sun in it, for a moving observer: blue overhead, by Rayleigh's law at every
// wavelength, and the colour of the haze at the horizon.

struct Sky {
  up: vec4f,  // the vertical, in camera axes
  sun: vec4f, // towards the sun, and the cosine of its radius
};

@group(1) @binding(0) var<uniform> sky: Sky;

// Temperature over WARM at which the clear sky overhead shines in the infrared: about 255 K.
const SKY_WARMTH = 0.86;

struct SkyOut {
  @builtin(position) clip: vec4f,
  @location(0) ndc: vec2f,
};

@vertex
fn vs(@builtin(vertex_index) i: u32) -> SkyOut {
  let xy = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
  return SkyOut(vec4f(xy, 1.0, 1.0), xy);
}

@fragment
fn fs(in: SkyOut) -> @location(0) vec4f {
  let seen = normalize(vec3f(in.ndc / frame.proj.xy, -1.0));
  // Aberration backwards: where this light comes from in the city.
  let u = frame.boost.xyz;
  let g = frame.boost.w;
  let bent = normalize(seen + u * (dot(u, seen) / (g + 1.0) - 1.0));
  let n = select(seen, bent, frame.effects.x > 0.5);
  let d = select(1.0, shift_seen(seen), frame.shift.w > 0.5);

  let height = max(dot(n, sky.up.xyz), 0.0);
  let haze = exp(-4.5 * height);
  let to_sun = dot(n, sky.sun.xyz);
  let glow = 0.25 * pow(max(to_sun, 0.0), 24.0) + 1.5 * pow(max(to_sun, 0.0), 900.0);
  let disc = 300.0 * smoothstep(sky.sun.w - 0.000012, sky.sun.w, to_sun);
  let fog = to_linear(frame.fog.rgb) * mix(0.1, 1.0, haze);
  let white = vec3f(glow + disc);
  let more = HAZE_BEYOND * dot(fog, LUMINANCE) + vec2f(glow + disc);
  // The air's own warmth: near the horizon there is enough of it to be black, overhead it is
  // thinner and colder.
  let warmth = mix(SKY_WARMTH, 1.0, haze);
  return vec4f(spectral_picture(fog + white, more, 0.2 * (1.0 - haze), d, warmth), 1.0);
}
