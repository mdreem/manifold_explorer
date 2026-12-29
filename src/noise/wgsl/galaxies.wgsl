// A sky full of galaxies, all made up. They have a size, unlike stars, so bent light stretches them into arcs.

// One population on n × n cells of a cube face. `at` runs over the face from 0 to 1, and `wide` is the size of a
// pixel's footprint there. A galaxy is an ellipse whose light falls off with the distance from its middle. Bending
// light never changes how bright a surface is, only how large it looks. So nothing here depends on magnification.
fn galaxy_layer(at: vec2f, wide: f32, n: f32, density: f32, size: f32, seed: f32) -> vec3f {
  let pos = at * n;
  let cell = floor(pos);
  let blur = wide * n;
  let mean = vec3f(0.95, 0.85, 0.75) * density * size * size * 0.55;
  let far = smoothstep(0.4, 1.2, blur);
  if (far >= 1.0) {
    return mean;
  }
  var sum = vec3f(0.0);
  for (var y = -1.0; y <= 1.0; y += 1.0) {
    for (var x = -1.0; x <= 1.0; x += 1.0) {
      let c = cell + vec2f(x, y);
      let h = hash3(vec3f(c, seed));
      if (h.z > density) {
        continue;
      }
      let k = hash3(vec3f(c, seed + 57.0));
      let o = pos - (c + 0.2 + 0.6 * h.xy);
      let turn = 6.2832 * k.x;
      let along = dot(o, vec2f(cos(turn), sin(turn)));
      let across = dot(o, vec2f(-sin(turn), cos(turn)));
      let radius = size * mix(0.35, 1.0, k.y * k.y);
      let thin = mix(0.25, 1.0, k.z);
      // Blurred to the size of a pixel, with the same light in all.
      let a = sqrt(radius * radius + 0.3 * blur * blur);
      let b = sqrt(radius * radius * thin * thin + 0.3 * blur * blur);
      let r = length(vec2f(along / a, across / b));
      let edge = 1.0 - smoothstep(0.6, 1.0, max(abs(o.x), abs(o.y)));
      let light = edge * radius * radius * thin / (a * b);
      let kind = fract(h.x * 17.0 + k.y * 5.0);
      let disc = mix(vec3f(0.45, 0.62, 1.0), vec3f(1.0, 0.7, 0.42), kind);
      sum += light * (0.55 * exp(-3.2 * r) * disc + 0.9 * exp(-12.0 * r) * vec3f(1.0, 0.86, 0.65));
    }
  }
  return mix(sum, mean, far);
}

// The galaxies in direction d, where a pixel's footprint is dx by dy.
fn galaxies(d: vec3f, dx: vec3f, dy: vec3f) -> vec3f {
  let ad = abs(d);
  var face: f32;
  var uv: vec2f;
  if (ad.x >= ad.y && ad.x >= ad.z) {
    face = select(1.0, 0.0, d.x > 0.0);
    uv = d.yz / ad.x;
  } else if (ad.y >= ad.z) {
    face = select(3.0, 2.0, d.y > 0.0);
    uv = d.xz / ad.y;
  } else {
    face = select(5.0, 4.0, d.z > 0.0);
    uv = d.xy / ad.z;
  }
  // Even in the angle, as for the stars.
  let at = atan(uv) * 0.63662 + 0.5;
  let wide = longest(dx, dy) * 0.63662;
  let id = 17.0 * face + 3.0;
  return 1.6 * galaxy_layer(at, wide, 9.0, 0.45, 0.24, id)
    + 0.9 * galaxy_layer(at, wide, 30.0, 0.4, 0.2, id + 200.0)
    + 0.5 * galaxy_layer(at, wide, 120.0, 0.35, 0.2, id + 400.0);
}
