// The object's looks: the Earth from satellite maps (src/render/planet-maps.ts), with clouds, sea
// glint, city lights and an atmosphere. Everything here is in units of its radius, about its
// centre, for a ray that is close to straight there (`Line` in lookup.wgsl).

@group(0) @binding(3) var map_sampler: sampler;
@group(0) @binding(4) var ground_map: texture_2d<f32>;
@group(0) @binding(5) var cloud_map: texture_2d<f32>;
// Layers: height, water, lights at night.
@group(0) @binding(6) var layer_map: texture_2d_array<f32>;

// Light a white surface sends back with the sun overhead.
const SUNLIGHT = 3.2;
// Longitude of the middle of the face towards the throat, as a fraction of a turn from the
// maps' left edge.
const FACE_LONGITUDE = 0.56;
// Optical depth of the air straight up, in red, green and blue (Rayleigh scattering):
// the Earth's, 8 km of 5.8, 13.5 and 33.1 per 1000 km (Bruneton & Neyret 2008).
const AIR_DEPTH = vec3f(0.046, 0.108, 0.265);
// The height over which it thins by e. Three times the Earth's, so that a small planet shows it.
const AIR_SCALE = 0.004;

struct Globe {
  east: vec3f,
  pole: vec3f,
  face: vec3f,
  sun: vec3f,
};

// A fixed frame on the planet: a pole perpendicular to m, a face towards increasing ℓ (the
// throat, from the far side), and a sun off to one side of it.
fn globe() -> Globe {
  let m = P.obj.xyz;
  let face = sign(P.look.z) * m;
  var pole = vec3f(0.0, 0.0, 1.0) - m.z * m;
  if (dot(pole, pole) < 1e-6) {
    pole = vec3f(0.0, 1.0, 0.0) - m.y * m;
  }
  pole = normalize(pole);
  let east = cross(pole, m);
  return Globe(east, pole, face, normalize(0.55 * face + 0.75 * east + 0.35 * pole));
}

// Air between a place at height h and space, towards a direction at cosine mu to the vertical,
// as a multiple of the air above sea level (Schüler's fit to the Chapman function).
fn air_towards(h: f32, mu: f32) -> f32 {
  let x = (1.0 + h) / AIR_SCALE;
  let c = sqrt(0.5 * PI * x);
  let above = exp(-h / AIR_SCALE);
  let slant = c / ((c - 1.0) * abs(mu) + 1.0);
  if (mu >= 0.0) {
    return above * slant;
  }
  // Downwards: past the lowest point and out again.
  let low = (1.0 + h) * sqrt(1.0 - mu * mu) - 1.0;
  return max(2.0 * c * exp(-max(low, 0.0) / AIR_SCALE) - above * slant, 0.0);
}

struct Air {
  light: vec3f,
  through: vec3f,
};

// The air along a line from s0 to s1: the sunlight it scatters to the eye, and what it lets
// through from behind. Light is scattered once.
fn air(line: Line, s0: f32, s1: f32, sun: vec3f) -> Air {
  const STEPS = 12;
  let ds = (s1 - s0) / f32(STEPS);
  let c = dot(line.w, sun);
  let scattered = SUNLIGHT * 0.1875 * (1.0 + c * c);
  var light = vec3f(0.0);
  var depth = 0.0;
  for (var i = 0; i < STEPS; i++) {
    let p = line.q + (s0 + (f32(i) + 0.5) * ds) * line.w;
    let r = length(p);
    let h = max(r - 1.0, 0.0);
    let here = exp(-h / AIR_SCALE) * ds / AIR_SCALE;
    let mu = dot(p, sun) / r;
    // In the planet's shadow, the sun is behind the ground.
    let low = select(1.0, r * sqrt(max(1.0 - mu * mu, 0.0)) - 1.0, mu < 0.0);
    let lit = smoothstep(-0.004, 0.004, low);
    let along = depth + 0.5 * here + air_towards(h, mu);
    light += lit * here * AIR_DEPTH * exp(-AIR_DEPTH * along);
    depth += here;
  }
  return Air(light * scattered, exp(-AIR_DEPTH * depth));
}

fn lattice(p: vec3f) -> f32 {
  let i = floor(p);
  let f = p - i;
  let u = f * f * (3.0 - 2.0 * f);
  let low = mix(
    mix(hash3(i).x, hash3(i + vec3f(1.0, 0.0, 0.0)).x, u.x),
    mix(hash3(i + vec3f(0.0, 1.0, 0.0)).x, hash3(i + vec3f(1.0, 1.0, 0.0)).x, u.x),
    u.y,
  );
  let high = mix(
    mix(hash3(i + vec3f(0.0, 0.0, 1.0)).x, hash3(i + vec3f(1.0, 0.0, 1.0)).x, u.x),
    mix(hash3(i + vec3f(0.0, 1.0, 1.0)).x, hash3(i + vec3f(1.0, 1.0, 1.0)).x, u.x),
    u.y,
  );
  return mix(low, high, u.z);
}

// Noise of mean 0 finer than the maps, for views from close up. `pixel` is the size of a pixel
// on the ground: octaves too fine for it are left out.
fn grain(p: vec3f, pixel: f32) -> f32 {
  var frequency = 300.0;
  var strength = 1.0;
  var sum = 0.0;
  for (var i = 0; i < 6; i++) {
    let seen = 1.0 - smoothstep(0.2, 0.5, pixel * frequency);
    if (seen <= 0.0) {
      break;
    }
    sum += seen * strength * (lattice(p * frequency + 17.0 * f32(i)) - 0.5);
    frequency *= 2.1;
    strength *= 0.62;
  }
  return sum;
}

// The ground and clouds at the point with outward normal `nrm`, seen along w. `gx` and `gy` are
// how nrm changes from one pixel to the next.
fn ground(nrm: vec3f, w: vec3f, gx: vec3f, gy: vec3f, g: Globe) -> vec3f {
  let sin_lat = clamp(dot(nrm, g.pole), -1.0, 1.0);
  let cos_lat = max(sqrt(1.0 - sin_lat * sin_lat), 1e-3);
  let lon = atan2(dot(nrm, g.east), dot(nrm, g.face));
  // The way east and north along the ground.
  let easting = normalize(cross(g.pole, nrm) + 1e-6 * g.east) * sign(P.look.z);
  let northing = normalize(g.pole - sin_lat * nrm + 1e-6 * g.east);
  let uv = vec2f(FACE_LONGITUDE + lon / (2.0 * PI), acos(sin_lat) / PI);
  // From a step on the ground to one on the maps, without the jump at the date line.
  let per = vec2f(1.0 / (2.0 * PI * cos_lat), -1.0 / PI);
  let dx = per * vec2f(dot(gx, easting), dot(gx, northing));
  let dy = per * vec2f(dot(gy, easting), dot(gy, northing));
  let pixel = max(length(gx), length(gy));

  let fine = grain(nrm, pixel);
  let day = textureSampleGrad(ground_map, map_sampler, uv, dx, dy).rgb * (1.0 + 0.5 * fine);
  let water = textureSampleGrad(layer_map, map_sampler, uv, 1, dx, dy).r;
  let lights = textureSampleGrad(layer_map, map_sampler, uv, 2, dx, dy).r;

  // Mountains: tilt the ground by the slope of the height map.
  let step = max(vec2f(1.0 / 2048.0, 1.0 / 1024.0), max(abs(dx), abs(dy)));
  let rise = vec2f(
    textureSampleGrad(layer_map, map_sampler, uv + vec2f(step.x, 0.0), 0, dx, dy).r
      - textureSampleGrad(layer_map, map_sampler, uv - vec2f(step.x, 0.0), 0, dx, dy).r,
    textureSampleGrad(layer_map, map_sampler, uv + vec2f(0.0, step.y), 0, dx, dy).r
      - textureSampleGrad(layer_map, map_sampler, uv - vec2f(0.0, step.y), 0, dx, dy).r,
  ) / (2.0 * step);
  let slope = 0.03 * rise * per;
  let tilted = normalize(nrm - (1.0 - water) * (slope.x * easting + slope.y * northing));

  // Clouds drift slowly. A second look at them towards the sun gives their shadow on the ground
  // and the shading of their own sides.
  let sky_uv = uv + vec2f(0.0004 * P.proj.w, 0.0);
  let towards = g.sun - dot(g.sun, nrm) * nrm;
  let shift = 0.004 * per * vec2f(dot(towards, easting), dot(towards, northing));
  let cover = textureSampleGrad(cloud_map, map_sampler, sky_uv, dx, dy).r;
  let sunward = textureSampleGrad(cloud_map, map_sampler, sky_uv + shift, dx, dy).r;
  // The grain frays the edges and leaves clear sky and solid cloud alone.
  let cloud = clamp(cover + 2.4 * fine * cover * (1.0 - cover), 0.0, 1.0);

  let up = dot(nrm, g.sun);
  let sunlight = SUNLIGHT * exp(-AIR_DEPTH * air_towards(0.0, up)) * smoothstep(-0.02, 0.02, up);
  let ambient = 0.012 * SUNLIGHT + 0.05 * SUNLIGHT * smoothstep(-0.15, 0.3, up);

  var land = day * (sunlight * max(dot(tilted, g.sun), 0.0) * (1.0 - 0.6 * sunward) + ambient);
  // Sunlight mirrored by the waves, spread by their slopes.
  let halfway = normalize(g.sun - w);
  let fresnel = 0.02 + 0.98 * pow(1.0 - clamp(dot(halfway, -w), 0.0, 1.0), 5.0);
  let glint = fresnel * 10.0 * pow(max(dot(nrm, halfway), 0.0), 80.0);
  land += water * glint * sunlight * max(up, 0.0) * (1.0 - sunward);
  land += vec3f(1.0, 0.68, 0.36) * lights * 1.4 * smoothstep(0.08, -0.12, up);

  let sides = 1.0 - 0.45 * clamp(sunward - cover, -0.4, 1.0);
  let white = 0.8 * sides * (sunlight * max(up, 0.0) + ambient);
  return mix(land, white, cloud);
}
