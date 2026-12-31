#include "curved/project"

struct Frame {
  view: mat4x4f,     // world -> camera, an SO(4) matrix
  proj: vec4f,       // fx, fy, radius R, time
  fog: vec4f,        // rgb, density per unit length
  lamp: vec4f,       // lamp position in camera coordinates
  lamp_color: vec4f, // rgb · power, w = 1 point lamp, 2 lamp at infinity (E³, H³), 3 point lamp in
                     // S³ whose light also comes the long way round
  light: vec4f,      // headlight, ambient, lamp falloff floor, fill light on figures
  geom: vec4f,       // curvature K (+1, 0, −1), depth per unit distance, dimming per unit distance,
                     // distance where the drawn world ends (0: nowhere)
  boost: vec4f,      // the observer's motion past the camera: γβ along its direction, γ
  shift: vec4f,      // x: 1 to shift the colours of light by that motion; for the spectral model
                     // y: 1 with the change in brightness, z: exposure, w: 1 with any shift
  screen: vec4f,     // the picture's corner and size in pixels
  effects: vec4f,    // 1 with, 0 without: aberration, the delay of light, the contraction of what
                     // moves, the glow of warm things; only for the spectral model
  dark: vec4f,       // x: the share of the light at rest that is shown in grey where less arrives
};

struct PassInfo {
  sign: f32,   // +1 direct, −1 antipodal
  offset: f32, // 0 direct, π antipodal
  _pad0: f32,
  _pad1: f32,
};

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<uniform> pass_info: PassInfo;
@group(0) @binding(2) var<storage, read> blackbody: array<vec4f>;

@group(0) @binding(4) var shifts: texture_2d<f32>;
@group(0) @binding(5) var shifts_sampler: sampler;
@group(0) @binding(6) var moving_shifts: texture_2d<f32>;

struct Shade {
  map: SunMap,
  // For things near by at rest, far off at rest, and in motion: the middle of the map (x, z), 1 /
  // half its side, and the metres by which surfaces are lifted off what may shade them.
  parts: array<vec4f, 3>,
};
@group(0) @binding(7) var<uniform> shade: Shade;
@group(0) @binding(8) var sun_maps: texture_depth_2d_array;
@group(0) @binding(9) var sun_maps_sampler: sampler_comparison;

// Whether things cast shadows (src/render/curved/sun-shadows.ts); only in flat space.
override SHADOWS: bool = false;

// Whether colours go through the spectral model (src/relativity/spectrum.ts).
override SPECTRAL: bool = false;

// The curvature K if it never changes: the compiler then drops all that is for other spaces.
override CURVATURE: f32 = 9.0;

fn curvature() -> f32 {
  if (CURVATURE < 9.0) {
    return CURVATURE;
  }
  return frame.geom.x;
}

#include "render/light"
#include "relativity/spectral"
#include "relativity/motion"
#include "curved/sunmap"

// Where the observer sees a point q of the model, for one flying past the camera: relativistic
// aberration. (|v|, v) is a null vector for v = q.xyz, and this is its Lorentz transform (see
// aberrate() in src/math/boost.ts); at rest it is v itself. Straight edges are seen slightly
// curved, so between the corners of a triangle this is only as good as the mesh is fine.
fn project_seen(q: vec4f, chi: f32) -> vec4f {
  let v = q.xyz;
  let u = select(frame.boost.xyz, vec3f(0.0), SPECTRAL && frame.effects.x < 0.5);
  let seen = v + u * (dot(u, v) / (frame.boost.w + 1.0) + length(v));
  return project(vec4f(seen, q.w), frame.proj.x, frame.proj.y, chi * frame.geom.y);
}

// How things in motion are to be seen.
fn laws() -> Laws {
  return Laws(frame.effects.y > 0.5, frame.effects.z > 0.5);
}

// The normal, projected onto the tangent space at p (in E³ it already lies there).
fn unit_normal(p: vec4f, v: vec4f) -> vec4f {
  let k = curvature();
  if (k < -0.5) {
    return unit_normal_hyperbolic(p, v);
  }
  let n = v - k * gdot(v, p, k) * p;
  return n / sqrt(max(gdot(n, n, k), 1e-12));
}

// In H³ the entries of p and v grow like cosh χ, and ⟨n, n⟩ = 1 is a difference of their squares, of
// which 32 bits leave nothing from χ ≈ 8 on. So the normal is carried to the camera along the
// geodesic, where it is an ordinary vector of three numbers, made a unit vector there, and carried
// back.
fn unit_normal_hyperbolic(p: vec4f, v: vec4f) -> vec4f {
  // What v has along p; far out it is left out, for the reason given in to_model().
  let off = select(0.0, gdot(v, p, -1.0), p.w < FAR_OUT);
  let there = normalize(v.xyz + off * p.xyz - p.xyz * ((v.w + off * p.w) / (1.0 + p.w)));
  let along = dot(there, p.xyz);
  return vec4f(there + p.xyz * (along / (1.0 + p.w)), along);
}

// Light arriving at a surface point p (on the model) with unit normal n.
fn surface_light(p: vec4f, n: vec4f) -> vec3f {
  return fill_light(p, n) + lamp_light(p, n, false);
}

// The part that comes from all around.
fn fill_light(p: vec4f, n: vec4f) -> f32 {
  let k = curvature();
  // Headlight: light arrives from the camera along the geodesic through p. The tangent at p
  // pointing to the camera (0,0,0,1) is e_w − p_w·p. Both arcs carry light, hence abs().
  // The same formula holds in all three models: it is e_w projected onto the tangent space. Its
  // length is |xyz| in all of them, and since n is tangent, its product with n is k·n_w in the
  // curved ones; written out, both would be differences of large numbers far out in H³.
  let across = select(k * n.w, dot(n.xyz, p.xyz), abs(k) < 0.5);
  let head = min(abs(across) / max(length(p.xyz), 1e-5), 1.0);
  return frame.light.y + frame.light.x * head;
}

// The part that comes from the lamp. It falls on the side of a surface that faces it, and on both
// sides of a leaf, which lets it through.
fn lamp_light(p: vec4f, n: vec4f, leaf: bool) -> vec3f {
  let k = curvature();
  var lamp_rgb = vec3f(0.0);
  if (frame.lamp_color.w > 0.5) {
    // A point lamp: its light spreads over spheres of area 4πR²·sin_K²(d), so irradiance
    // falls off as 1/sin²(d) in S³ (refocusing at the lamp's antipode), 1/d² in E³ and
    // 1/sinh²(d) in H³ (exponentially fast).
    // The way to the lamp is t = l − c·p, of length² s2. As n is tangent at p, its product with t
    // is that with l.
    var l = frame.lamp;
    var s2: f32;
    if (k > 0.5) {
      let c = clamp(dot(p, l), -1.0, 1.0);
      s2 = 1.0 - c * c;
    } else if (k < -0.5) {
      if (frame.lamp_color.w > 1.5) {
        // A lamp at an ideal point (l null): uniform on its horospheres, brighter towards it.
        // With −l the light runs towards that point, along the same geodesics and as bright.
        let c = -gdot(p, l, k);
        s2 = c * c;
      } else {
        let c = max(-gdot(p, l, k), 1.0);
        s2 = c * c - 1.0;
      }
    } else if (frame.lamp_color.w > 1.5) {
      // A lamp at infinity in E³: parallel light along l.xyz.
      s2 = 1.0;
    } else {
      l = l / l.w - p;
      s2 = dot(l.xyz, l.xyz);
    }
    let facing = gdot(n, l, k) / sqrt(max(s2, 1e-10));
    // In S³ the light also arrives from behind, the long way round, just as bright.
    let both = leaf || frame.lamp_color.w > 2.5;
    let lambert = min(select(max(facing, 0.0), abs(facing), both), 1.0);
    lamp_rgb = frame.lamp_color.rgb * lambert / max(s2, frame.light.z);
  }
  return lamp_rgb;
}

const NEAR_BY = 0;
const FAR_OFF = 1;
const IN_MOTION = 2;

// Whether the place p is on this part of the map: 1 inside, falling to 0 at its edge.
fn on_part(part: i32, p: vec3f) -> f32 {
  let at = (on_map(shade.map, p).xz - shade.parts[part].xy) * shade.parts[part].z;
  return clamp(12.0 * (1.0 - max(abs(at.x), abs(at.y))), 0.0, 1.0);
}

// The share of the sun's light that gets to p past the things on this part of the map.
fn light_past(part: i32, p: vec3f, n: vec3f) -> f32 {
  let place = shade.parts[part];
  let at = on_map(shade.map, p + n * place.w);
  let uv = 0.5 + 0.5 * (at.xz - place.xy) * place.z;
  let height = 1.0 - (at.y + place.w) * shade.map.slope.z;
  // Four looks, each of which the sampler blends from four texels (Reeves et al. 1987): a soft edge 3 texels wide.
  let texel = 1.0 / f32(textureDimensions(sun_maps).x);
  var lit = 0.0;
  for (var i = 0; i < 4; i++) {
    let o = vec2f(select(-0.75, 0.75, (i & 1) == 1), select(-0.75, 0.75, i > 1));
    lit += textureSampleCompareLevel(sun_maps, sun_maps_sampler, uv + o * texel, part, height);
  }
  return 0.25 * lit;
}

// The share of the sun's light that gets to a surface at p with the outward normal n. What stands
// still shades it as it is; for what moves, `casts` is its place in the map of moving things.
fn in_sun(p: vec3f, casts: vec3f, n: vec3f) -> f32 {
  if (!SHADOWS) {
    return 1.0;
  }
  let near = on_part(NEAR_BY, p);
  var lit = 1.0;
  if (near > 0.0) {
    lit = light_past(NEAR_BY, p, n);
  }
  if (near < 1.0) {
    let far = on_part(FAR_OFF, p);
    if (far > 0.0) {
      lit = mix(mix(1.0, light_past(FAR_OFF, p, n), far), lit, near);
    }
  }
  let moving = on_part(IN_MOTION, casts);
  if (lit > 0.0 && moving > 0.0) {
    lit *= mix(1.0, light_past(IN_MOTION, casts, n), moving);
  }
  return lit;
}

// The share of a surface's light that comes from the sky, not the sun. Set before arriving_from().
var<private> from_sky: f32 = 0.0;

// The colour after dimming and haze over the distance chi. Where the drawn world ends, it has
// faded into the background, so nothing appears or disappears at the edge.
fn haze(rgb: vec3f, chi: f32) -> vec3f {
  return mix(frame.fog.rgb, rgb * exp(-frame.geom.z * chi), clearness(chi));
}

// How much of the light from the distance chi gets through the haze.
fn clearness(chi: f32) -> f32 {
  let end = frame.geom.w;
  var seen = exp(-frame.fog.w * chi * frame.proj.z);
  if (end > 0.0) {
    seen *= 1.0 - smoothstep(0.4 * end, end, chi);
  }
  return seen;
}

// What reaches the observer from the surface point p at the distance chi: dimming and haze on the
// way, then the Doppler shift of light from that direction, γ + γβ·d.
fn arriving(rgb: vec3f, p: vec4f, chi: f32) -> vec3f {
  return arriving_from(rgb, vec3f(1.0), p, chi);
}

// The same for a surface with a known look beyond the visible: `beyond` is its brightness in the
// near infrared and ultraviolet, relative to the visible, and its temperature relative to WARM.
// Only the spectral model takes note of it.
fn arriving_from(rgb: vec3f, beyond: vec3f, p: vec4f, chi: f32) -> vec3f {
  if (SPECTRAL) {
    let surface = to_linear(rgb) * exp(-frame.geom.z * chi);
    let fog = to_linear(frame.fog.rgb);
    let seen = clearness(chi);
    let light = mix(fog, surface, seen);
    let more = mix(HAZE_BEYOND * dot(fog, LUMINANCE), beyond.xy * dot(surface, LUMINANCE), seen);
    let d = select(1.0, shift_from(p), frame.shift.w > 0.5);
    // Haze is as warm as what it hides, so it takes nothing away from the light of warmth.
    let warm = own_glow(beyond.z, d);
    var shown = shifted_light(light, more, 0.0, d, frame.shift.y);
    if (SHADOWS) {
      shown *= mix(vec3f(1.0), skylight_colour(d), from_sky * seen);
    }
    return exposed(shown + warm, light);
  }
  let light = haze(rgb, chi);
  if (frame.shift.x < 0.5) {
    return light;
  }
  return shift_encoded(light, shift_from(p));
}

// How the light of a moving surface is shifted: on its way from there to a camera at rest, on its
// way there from the lamp. The light from all around has a shift for every direction, for which it
// takes `through`, the surface's motion_past().
struct Shifts {
  sent: f32,
  lamp: f32,
  through: vec2f,
};

// The same for a surface that moves: `around` and `lamp` are its looks in the light from all around
// and in that of the lamp alone, `paint` its colour. Things in motion only exist in worlds with the
// spectral model.
fn arriving_moving(
  paint: vec3f, around: vec3f, lamp: vec3f, beyond: vec3f, by: Shifts, p: vec4f, chi: f32,
) -> vec3f {
  let shown = frame.shift.w > 0.5;
  let still = select(1.0, shift_from(p), shown);
  let d = select(1.0, still * by.sent, shown);
  let beaming = frame.shift.y;
  var light = moving_light(lamp, beyond.xy * dot(lamp, LUMINANCE), d,
    select(1.0, by.lamp, shown), 1.0, beaming);
  let got = select(vec2f(1.0), received_around(by.through), shown);
  var sky = moving_light(around, beyond.xy * dot(around, LUMINANCE), d, got.x, got.y, beaming);
  if (SHADOWS) {
    sky *= skylight_colour(d * got.x);
  }
  light += sky;
  light += own_glow(beyond.z, d);
  if (shown && frame.effects.w > 0.5) {
    light += reflectance(to_linear(paint), beyond.xy, d) * heat_around(by.through, d, beaming);
  }
  let fog = to_linear(frame.fog.rgb);
  let air = shifted_light(fog, HAZE_BEYOND * dot(fog, LUMINANCE), 0.0, still, beaming);
  let clear = clearness(chi);
  return exposed(mix(air, light, clear), mix(fog, lamp + around, clear));
}

// The direction in which the observer sees the pixel being drawn. Between the corners of a triangle
// it is not quite that of the point p that is drawn there, since aberration bends straight lines,
// and shifted light has bands of colour fine enough to show that.
var<private> looking: vec3f;

fn look_at_pixel(position: vec4f) {
  let at = (position.xy - frame.screen.xy) / frame.screen.zw;
  looking = normalize(vec3f((2.0 * at.x - 1.0) / frame.proj.x, (1.0 - 2.0 * at.y) / frame.proj.y,
    -1.0));
}

// Doppler factor of light that is seen to come from the direction `seen`, from things at rest.
// Without aberration that is the direction it has for someone at rest.
fn shift_seen(seen: vec3f) -> f32 {
  return select(1.0 / slowed(seen), frame.boost.w + dot(frame.boost.xyz, seen), frame.effects.x < 0.5);
}

// γ − γβ·seen. Close to the way ahead that is a small difference of large numbers, so it is taken
// from (γ − x)(γ + x) = 1 + |γβ × seen|² there.
fn slowed(seen: vec3f) -> f32 {
  let u = frame.boost.xyz;
  let along = dot(u, seen);
  let across = cross(u, seen);
  return select(frame.boost.w - along, (1.0 + dot(across, across)) / (frame.boost.w + along), along > 0.0);
}

// Light as the screen shows it. Where shifts leave less of it than a share of what there is `at_rest`,
// the rest is filled up in a cold grey, as an image intensifier would show it.
fn exposed(light: vec3f, at_rest: vec3f) -> vec3f {
  let seen = frame.shift.z * light;
  let missing = frame.dark.x * dot(at_rest, LUMINANCE) - dot(seen, LUMINANCE);
  return to_screen(seen + max(missing, 0.0) * INTENSIFIED);
}
const INTENSIFIED = vec3f(0.85, 1.0, 1.25);

// The light that a thing gives off by its own warmth.
fn own_glow(warmth: f32, d: f32) -> vec3f {
  if (frame.effects.w < 0.5) {
    return vec3f(0.0);
  }
  return heat_light(warmth, d, frame.shift.y);
}

// Doppler factor of light from a point at rest.
fn shift_from(p: vec4f) -> f32 {
  if (SPECTRAL) {
    return shift_seen(looking);
  }
  let d = pass_info.sign * p.xyz / max(length(p.xyz), 1e-9);
  return frame.boost.w + dot(frame.boost.xyz, d);
}

// Haze scatters short waves a little better.
const HAZE_BEYOND = vec2f(0.8, 1.1);

fn spectral_picture(rgb: vec3f, more: vec2f, blue: f32, d: f32, warmth: f32) -> vec3f {
  let light = shifted_light(rgb, more, blue, d, frame.shift.y) + own_glow(warmth, d);
  return exposed(light, rgb + blue * vec3f(1.0));
}

// A lamp of one wavelength (nm): unlike paint it has a spectrum we know exactly.
fn lamp_picture(nm: f32, power: f32, p: vec4f, chi: f32) -> vec3f {
  let d = select(1.0, shift_from(p), frame.shift.w > 0.5);
  let gain = select(1.0, d * d * d * d, frame.shift.y > 0.5);
  return own_light_picture(power * gain * pure_light(nm / d), d, chi);
}

// A lamp that glows as a black body at `kelvin`, dimmed so that at `rest` kelvin its brightness is
// `power`. Shifted by d, its light is that of a body d times as hot, colour and brightness alike.
// If it moves itself, `kelvin` has the shift of that motion in it.
fn glow_picture(kelvin: f32, power: f32, rest: f32, p: vec4f, chi: f32) -> vec3f {
  let d = select(1.0, shift_from(p), frame.shift.w > 0.5);
  let light = max(bb(kelvin * d), vec3f(0.0));
  let bright = select(dot(light, LUMINANCE), dot(bb(rest), LUMINANCE), frame.shift.y > 0.5);
  return own_light_picture(power * light / max(bright, 1e-20), d, chi);
}

// Light of a lamp, already shifted, behind the haze.
fn own_light_picture(lamp: vec3f, d: f32, chi: f32) -> vec3f {
  let fog = to_linear(frame.fog.rgb);
  let air = shifted_light(fog, HAZE_BEYOND * dot(fog, LUMINANCE), 0.0, d, frame.shift.y);
  let light = mix(air, lamp, clearness(chi));
  return to_screen(frame.shift.z * (light + own_glow(1.0, d)));
}
