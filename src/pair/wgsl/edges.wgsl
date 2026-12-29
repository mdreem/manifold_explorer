// More rays for the pixels that need them. One ray says "dark" or "sky" for a whole pixel, which makes steps of an
// edge, and hits or misses what is finer. Most pixels are far from any edge, so the rest can have nine.

// How far (as a chord) the sky may move from one pixel to the next before a pixel counts as an edge.
const EDGE_JUMP = 0.5;

// What is known of each pixel's own ray.
@group(0) @binding(3) var rays: texture_2d<f32>;

// Whether a pixel is unlike one of the four beside it. Taking in the diagonal ones changes nothing one can see.
fn is_edge(at: vec2i, ray: vec4f) -> bool {
  let last = vec2i(textureDimensions(rays)) - 1;
  for (var n = 0; n < 4; n++) {
    let step = (n & 2) - 1;
    let beside = select(vec2i(step, 0), vec2i(0, step), (n & 1) == 1);
    let other = textureLoad(rays, clamp(at + beside, vec2i(0), last), 0);
    if (other.w != ray.w || distance(other.xyz, ray.xyz) > EDGE_JUMP) {
      return true;
    }
  }
  return false;
}

// Nine points in a pixel: a square grid, turned so that no two share a row or a column. An edge that is nearly
// upright or level then has nine shades, where an upright grid would give it three.
fn spot(i: i32, j: i32) -> vec2f {
  return vec2f(f32(3 * i - j), f32(i + 3 * j)) / 9.0;
}

// How the direction on the sky changes along one row of three points, near the one at `n`, if two are on the sky.
fn along(row: array<vec4f, 3>, n: i32) -> vec4f {
  for (var i = 0; i < 2; i++) {
    // The pair with the point in it first; for the middle one either.
    let from_ = select(i, 1 - i, n == 2);
    let a = row[from_];
    let b = row[from_ + 1];
    if (i32(a.w) == SKY && i32(b.w) == SKY && (n == from_ || n == from_ + 1)) {
      return vec4f(b.xyz - a.xyz, 1.0);
    }
  }
  return vec4f(0.0);
}

// The mean colour of nine rays through a pixel. `middle` is the one already traced.
fn several(ndc: vec2f, middle: vec4f) -> vec3f {
  // From pixels, with y down, to the screen from -1 to 1.
  let pixel = vec2f(2.0, -2.0) / vec2f(textureDimensions(rays));
  var found: array<vec4f, 9>;
  for (var n = 0; n < 9; n++) {
    if (n == 4) {
      found[n] = middle;
      continue;
    }
    let seen = follow(P.cam.xyz, aim(ndc + pixel * spot(n % 3 - 1, n / 3 - 1)));
    found[n] = vec4f(seen.sky, f32(seen.what));
  }
  var sum = vec3f(0.0);
  for (var n = 0; n < 9; n++) {
    let i = n % 3;
    let j = n / 3;
    let ray = found[n];
    let frequency = frequency_of(aim(ndc + pixel * spot(i - 1, j - 1)));
    var prints = mat2x3f();
    if (i32(ray.w) == SKY) {
      var a = along(array(found[3 * j], found[3 * j + 1], found[3 * j + 2]), i);
      var b = along(array(found[i], found[i + 3], found[i + 6]), j);
      // Alone on the sky: what the point would cover without lensing.
      let least = P.proj.z / frequency * 0.3514;
      if (a.w == 0.0 && b.w == 0.0) {
        let side = select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), abs(ray.z) < 0.7);
        a = vec4f(normalize(cross(ray.xyz, side)) * least, 1.0);
      }
      if (a.w == 0.0) {
        a = vec4f(cross(ray.xyz, b.xyz), 1.0);
      } else if (b.w == 0.0) {
        b = vec4f(cross(ray.xyz, a.xyz), 1.0);
      }
      // From the turned grid back to whole pixels to the right and down.
      prints = 0.9 * mat2x3f(3.0 * a.xyz - b.xyz, a.xyz + 3.0 * b.xyz);
    }
    sum += colour(ray, prints, frequency);
  }
  return sum / 9.0;
}
