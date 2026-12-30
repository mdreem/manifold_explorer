// The real stars of a catalogue, drawn as points like the invented ones (render/stars): each is a dot of fixed
// width in pixels, brightened by lensing. The shader that includes this declares
// `star_table: array<vec4f>`, made by starTable in src/render/real-stars.ts.
//
// A spatial index finds them: the sky is cut into cells, and each cell knows its own stars, so a pixel looks at a
// handful of 118,000. Bright, middling and faint stars have grids of their own, since a pixel that covers much
// sky, where light is squeezed, can still tell the few bright ones apart when the faint ones have merged.
#include "render/stars"

// Light spreads in every eye and lens: this share of a dot's peak has a glare this many times as wide. It drowns
// except round bright stars, which so look larger. Only the first grid, with the bright stars, has it.
const GLARE: f32 = 0.05;
const GLARE_WIDER: f32 = 3.0;

// As in real-stars.ts: cells per face of the cube in each grid, cells that a face repeats of its neighbours on
// each side, and steps per face of the map of haze.
const STAR_GRIDS = array<f32, 3>(8.0, 32.0, 128.0);
const STAR_RIM: f32 = 3.0;
const HAZE_N: f32 = 16.0;

// Light of temperature t and luminance 1 before it was shifted by g. Without `brighten`, also after.
fn starlight(t: f32, per_luminance: f32, g: f32, brighten: bool) -> vec3f {
  let c = bb(t * g);
  return c * select(1.0 / shift_luminance(c), per_luminance, brighten);
}

// The mean light per sr of each grid's stars around `at` on a face, and their mean temperatures.
fn star_haze(face: f32, at: vec2f) -> mat2x3f {
  let wide = HAZE_N + 1.0;
  let pos = at * HAZE_N;
  let low = min(floor(pos), vec2f(HAZE_N - 1.0));
  let f = pos - low;
  let row = 2u * u32((face * wide + low.y) * wide + low.x);
  let up = row + 2u * u32(wide);
  let light = mix(mix(star_table[row], star_table[row + 2u], f.x), mix(star_table[up], star_table[up + 2u], f.x), f.y);
  let warmth = mix(mix(star_table[row + 1u], star_table[row + 3u], f.x), mix(star_table[up + 1u], star_table[up + 3u], f.x), f.y);
  return mat2x3f(light.xyz, warmth.xyz);
}

// The catalogue's stars in direction d (a unit vector) with ray differentials dx, dy. `pixel` is the angle (rad) an
// unlensed pixel covers and g the shift of the light, which changes brightness too if `brighten`.
fn real_stars(d: vec3f, dx: vec3f, dy: vec3f, pixel: f32, g: f32, brighten: bool) -> vec3f {
  let o = on_face(d, dx, dy);
  // The sky that the pixel covers (sr), and the same for the brightening by lensing, which has a limit.
  let det = dot(d, cross(dx, dy));
  let area = max(abs(det), pixel * pixel / STAR_MAX_MAGNIFICATION);
  let inv = select(-1.0, 1.0, det >= 0.0) / max(abs(det), 1e-20);
  let peak = 1.0 / (STAR_SIGMA * STAR_SIGMA * area);
  let edge = sqrt(o.jx * o.jx + o.jy * o.jy);
  var col = vec3f(0.0);
  var first = 12.0 * (HAZE_N + 1.0) * (HAZE_N + 1.0); // row of the grid's first cell
  for (var i = 0; i < 3; i++) {
    let n = STAR_GRIDS[i];
    let wide = n + 2.0 * STAR_RIM;
    let pos = o.at * n;
    let cell = clamp(floor(pos), vec2f(0.0), vec2f(n - 1.0));
    // Not where lensing stretches the sky, whose measure is too rough for more than the dot itself.
    let glare = select(0.0, GLARE * min(2.0 * abs(det) / (pixel * pixel), 1.0), i == 0);
    let far = STAR_REACH * select(1.0, GLARE_WIDER, i == 0);
    let reach = far * edge * n;
    let start = first + o.face * wide * wide;
    first += 6.0 * wide * wide;
    // Once a pixel reaches past the cells searched, its stars merge into their mean light. Only the wide mean will
    // do: near a critical curve a pixel is long and thin, and single cells would show as streaks.
    let blur = smoothstep(0.6 * STAR_RIM, STAR_RIM, far * o.long * n);
    if (blur > 0.0) {
      let haze = star_haze(o.face, o.at);
      let t = haze[1][i];
      // 2π: a dot's light over its peak, in units of σ².
      col += blur * 6.2832 * (1.0 + glare * GLARE_WIDER * GLARE_WIDER) * haze[0][i] * starlight(t, 1.0 / shift_luminance(bb(t)), g, brighten);
    }
    if (blur >= 1.0) {
      continue;
    }
    let lo = max(floor(pos - reach), cell - STAR_RIM);
    let hi = min(floor(pos + reach), cell + STAR_RIM);
    for (var y = lo.y; y <= hi.y; y += 1.0) {
      for (var x = lo.x; x <= hi.x; x += 1.0) {
        let inside = star_table[u32(start + (y + STAR_RIM) * wide + x + STAR_RIM)];
        for (var row = u32(inside.x); row < u32(inside.y); row += 2u) {
          let star = star_table[row];
          // The star's offset, taken back to pixels.
          let off = star.xyz - d;
          let q = inv * vec2f(dot(d, cross(off, dy)), dot(d, cross(dx, off)));
          let r2 = dot(q, q);
          if (r2 > far * far) {
            continue;
          }
          let e = -0.5 * r2 / (STAR_SIGMA * STAR_SIGMA);
          let dot_light = exp(e) + glare * exp(e / (GLARE_WIDER * GLARE_WIDER));
          let kind = star_table[row + 1u];
          col += (1.0 - blur) * star.w * peak * dot_light * starlight(kind.x, kind.y, g, brighten);
        }
      }
    }
  }
  return col;
}
