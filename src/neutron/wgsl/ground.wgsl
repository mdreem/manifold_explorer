// What the star's ground looks like at a place `at` (a unit vector that turns with the star), where `dx`
// and `dy` are the changes of `at` to the next pixels, and g is the shift of its light.

@group(0) @binding(2) var map_sampler: sampler;
@group(0) @binding(3) var earth_map: texture_2d<f32>;

// Glow of the ground: black-body light, as the camera is tuned.
fn glow(at: vec3f, wide: f32, g: f32) -> vec3f {
  let soft = max(wide, 0.002);
  let in1 = smoothstep(soft, -soft, acos(clamp(dot(at, P.spot1.xyz), -1.0, 1.0)) - P.spot1.w);
  let in2 = smoothstep(soft, -soft, acos(clamp(dot(at, P.spot2.xyz), -1.0, 1.0)) - P.spot2.w);
  let tune = g / P.camera.x;
  let rest = bb(P.heat.x * tune) * max(1.0 - in1 - in2, 0.0);
  return P.heat.w * (rest + in1 * bb(P.heat.y * tune) + in2 * bb(P.heat.z * tune));
}

// How much of a pixel the lines at whole numbers cover. A line thinner than the pixel dims instead of
// flickering.
fn line_at(x: f32, wide: f32, half: f32) -> f32 {
  let gap = abs(fract(x - 0.5) - 0.5);
  let seen = max(half, 0.75 * wide);
  let on = (1.0 - smoothstep(seen - 0.75 * wide, seen + 0.75 * wide, gap)) * (half / seen);
  return mix(on, 2.0 * half, smoothstep(0.4, 1.0, wide));
}

// A net of lines `apart` degrees from each other. From far away a line is 1/25 as wide as its mesh, from close by it
// is a few pixels wide.
fn net(place: vec2f, wide: vec2f, across: f32, apart: f32) -> f32 {
  let w = wide / apart;
  let half = clamp(1.3 * w, vec2f(0.001), vec2f(0.02));
  let meridian = line_at(place.x / apart, w.x, half.x);
  let parallel = line_at(place.y / apart, w.y, half.y);
  // Finer nets fade out before they blur, and meridians end before they crowd at the poles.
  let fine = select(1.0, 1.0 - smoothstep(0.05, 0.25, max(w.x, w.y)), apart < 10.0);
  return fine * max(meridian * smoothstep(0.12, 0.3, across), parallel);
}

// The colours of the longitudes go once round, so that no two sides of the star look alike.
fn hue(lon: f32) -> vec3f {
  return 0.5 + 0.5 * cos(lon - vec3f(0.0, 2.1, 4.2));
}

// The paint: nets of lines on coloured ground, or the Earth.
fn paint(at: vec3f, dx: vec3f, dy: vec3f) -> vec3f {
  let across = max(length(at.xy), 1e-4);
  let lon = atan2(at.y, at.x);
  let lat = asin(clamp(at.z, -1.0, 1.0));
  // Changes of longitude and latitude to the next pixels, without the jump at 180°.
  let east = vec2f(at.x * dx.y - at.y * dx.x, at.x * dy.y - at.y * dy.x) / (across * across);
  let north = vec2f(dx.z, dy.z) / across;
  if (P.look.w > 1.5) {
    let uv = vec2f(0.5 + lon / (2.0 * PI), 0.5 - lat / PI);
    let sx = vec2f(east.x / (2.0 * PI), -north.x / PI);
    let sy = vec2f(east.y / (2.0 * PI), -north.y / PI);
    return textureSampleGrad(earth_map, map_sampler, uv, sx, sy).rgb;
  }
  let place = vec2f(lon, lat) / (PI / 180.0);
  let wide = vec2f(length(east), length(north)) / (PI / 180.0);
  // Lines every 15°, and finer ones that come into view close to the ground: 1° is 220 m.
  let lines = max(net(place, wide, across, 15.0), 0.6 * max(net(place, wide, across, 1.0), net(place, wide, across, 0.1)));
  let ground = mix(vec3f(0.35), hue(lon), smoothstep(0.0, 0.5, across)) * (0.75 + 0.25 * at.z);
  return mix(0.22 * ground, vec3f(0.75), 0.8 * lines);
}

fn ground_light(at: vec3f, dx: vec3f, dy: vec3f, g: f32) -> vec3f {
  let light = glow(at, max(length(dx), length(dy)), g);
  if (P.look.w < 0.5) {
    return light;
  }
  let colour = paint(at, dx, dy);
  if (P.camera.x > 1.5) {
    // The ground is dark for this camera, so the paint shines by itself.
    return light + shift_display(colour, g);
  }
  return light * (0.15 + 1.5 * colour);
}
