// The rays of most pixels from those of a few. Away from the shadows, neighbouring rays end close together on the sky,
// so a polynomial through every fourth one gives the rest to a small part of a pixel.

// As in src/render/sparse-ray-pass.ts.
const SPARSE = 4;
// How far a third-degree polynomial's highest term may move the sky over one gap between sparse rays, in pixels.
// What the polynomial leaves out is much smaller: a few hundredths of a pixel.
const MOST_BEND = 1.0;

// Every fourth ray, starting one gap before the picture.
@group(0) @binding(2) var sparse: texture_2d<f32>;

// Weights of four points, at -1, 0, 1 and 2, for the cubic through them at t.
fn cubic(t: f32) -> vec4f {
  return vec4f(
    -t * (t - 1.0) * (t - 2.0) / 6.0,
    (t + 1.0) * (t - 1.0) * (t - 2.0) / 2.0,
    -(t + 1.0) * t * (t - 2.0) / 2.0,
    (t + 1.0) * t * (t - 1.0) / 6.0,
  );
}

// The third difference of four points.
fn third(p: array<vec3f, 4>) -> f32 {
  return length(p[3] - p[0] + 3.0 * (p[1] - p[2]));
}

struct Filled {
  ray: vec4f,
  sure: bool,
};

// The ray of a pixel from the sixteen round it, if they agree.
fn filled(at: vec2i) -> Filled {
  let cell = at / SPARSE;
  let part = vec2f(at % SPARSE) / f32(SPARSE);
  let what = textureLoad(sparse, cell + 1, 0).w;
  var known: array<array<vec3f, 4>, 4>;
  for (var y = 0; y < 4; y++) {
    for (var x = 0; x < 4; x++) {
      let ray = textureLoad(sparse, cell + vec2i(x, y), 0);
      if (ray.w != what || i32(what) == LOST) {
        return Filled(vec4f(), false);
      }
      known[y][x] = ray.xyz;
    }
  }
  if (!has_direction(i32(what))) {
    return Filled(vec4f(0.0, 0.0, 0.0, what), true);
  }
  let wx = cubic(part.x);
  let wy = cubic(part.y);
  var bend = 0.0;
  var d = vec3f(0.0);
  for (var n = 0; n < 4; n++) {
    let row = known[n];
    bend = max(bend, third(row));
    bend = max(bend, third(array(known[0][n], known[1][n], known[2][n], known[3][n])));
    d += wy[n] * (wx.x * row[0] + wx.y * row[1] + wx.z * row[2] + wx.w * row[3]);
  }
  // How far the sky moves from pixel to pixel here, along the side where it moves more.
  let size = max(distance(known[1][1], known[1][2]), distance(known[1][1], known[2][1])) / f32(SPARSE);
  return Filled(vec4f(d / sqrt(dot(d, d)), what), bend < MOST_BEND * size);
}
