// A sky of invented point stars for the ray tracers, drawn the way a camera sees them: a star has no
// size, so however strongly gravity stretches the sky around it, its image is one dot. Lensing
// only makes it brighter, by the magnification (James, von Tunzelmann, Franklin & Thorne 2015,
// "Gravitational lensing by spinning black holes in astrophysics, and in the movie Interstellar").
//
// So a star is a Gaussian of fixed width in *pixels*, not on the sky. The caller passes the ray
// differentials (Igehy 1999): how the sky direction d changes from this pixel to the next one right (dx) and
// up or down (dy). Their inverse turns a star's offset on the sky into an offset on the screen,
// and one over their determinant is the magnification.
#include "render/light"
#include "render/hash"

// Width (σ) of a star's image, in pixels: the narrowest whose brightness stays steady as the
// star moves between pixel centres.
const STAR_SIGMA: f32 = 0.5;
// Light of the brightest faint star, integrated over the sky, in cells² of the fine grid.
const STAR_FLUX: f32 = 0.045;
// Two populations: many faint stars on a fine grid, and, on a grid COARSER times wider, few
// that are BRIGHTER times brighter. Where lensing squeezes the sky (inside the Einstein ring)
// the faint ones merge into a glow while the bright ones still stand apart.
const STAR_COARSER: f32 = 4.0;
const STAR_BRIGHTER: f32 = 4.0;
// Largest brightening by lensing, against a pixel that sees the sky unlensed: right on a
// critical curve a true point would be infinitely bright.
const STAR_MAX_MAGNIFICATION: f32 = 20.0;

// A star's image is cut off this far out, in pixels: 4 σ.
const STAR_REACH: f32 = 4.0 * STAR_SIGMA;
// Glow of stars too crowded to tell apart, as a fraction of their mean light. Below 1 because the
// screen clips the peaks of stars that do stand apart: with the full mean, a patch would visibly
// brighten where its stars merge.
const STAR_GLOW: f32 = 0.5;

// The longest axis of a pixel's footprint: the larger singular value of its two differentials.
fn longest(dx: vec3f, dy: vec3f) -> f32 {
  let xx = dot(dx, dx);
  let yy = dot(dy, dy);
  return sqrt(0.5 * (xx + yy + length(vec2f(xx - yy, 2.0 * dot(dx, dy)))));
}

// One population on a cube face, on n × n cells: a cell holds a star with probability `density`,
// jittered, with a power-law brightness up to `flux` and a black-body colour whose light is
// shifted by g. `uv` runs over the face from 0 to 1 and `jx`, `jy` are its change per pixel;
// `long1` is the longest it gets in any direction, and `unlensed` is it without lensing. `tint` is
// the average colour of the (shifted) stars.
fn star_layer(uv: vec2f, jx1: vec2f, jy1: vec2f, long1: f32, unlensed: f32, g: f32, tint: vec3f, n: f32, density: f32, flux: f32, seed: f32) -> vec3f {
  let pos = uv * n;
  let cell = floor(pos);
  let jx = jx1 * n;
  let jy = jy1 * n;
  // What a pixel sees once it covers more than the 3 × 3 cells searched: the mean over many
  // stars, of brightness flux/7 each.
  let mean = tint * (STAR_GLOW * 6.2832 / 7.0 * flux * density);
  let blur = smoothstep(1.0, 2.0, long1 * n);
  if (blur >= 1.0) {
    return mean;
  }
  let det = jx.x * jy.y - jx.y * jy.x;
  let area = max(abs(det), unlensed * unlensed * n * n / STAR_MAX_MAGNIFICATION);
  let peak = flux / (STAR_SIGMA * STAR_SIGMA * area);
  let inv = select(-1.0, 1.0, det >= 0.0) / max(abs(det), 1e-12);
  // Only cells whose star (at 0.2 to 0.8 across) can be within reach: mostly one or two.
  let reach = STAR_REACH * sqrt(jx * jx + jy * jy);
  let lo = max(ceil(pos - reach - 0.8), cell - 1.0);
  let hi = min(floor(pos + reach - 0.2), cell + 1.0);
  var col = vec3f(0.0);
  for (var y = lo.y; y <= hi.y; y += 1.0) {
    for (var x = lo.x; x <= hi.x; x += 1.0) {
      let c = vec2f(x, y);
      let h = hash3(vec3f(c, seed));
      if (h.z > density) {
        continue;
      }
      // The star's offset, taken back to pixels.
      let o = c + 0.2 + 0.6 * h.xy - pos;
      let q = inv * vec2f(jy.y * o.x - jy.x * o.y, jx.x * o.y - jx.y * o.x);
      let r2 = dot(q, q) / (STAR_SIGMA * STAR_SIGMA);
      if (r2 > STAR_REACH * STAR_REACH / (STAR_SIGMA * STAR_SIGMA)) {
        continue;
      }
      let m = pow(h.z / density, 6.0);
      let temp = 2800.0 + 12000.0 * fract(h.x * 7.13 + h.y * 3.7);
      col += bb(temp * g) / max(bb(temp).g, 1e-6) * (m * peak * exp(-0.5 * r2));
    }
  }
  return mix(col, mean, blur);
}

// Where a direction and its ray differentials fall on the faces of a cube.
struct OnFace {
  face: f32, // +x, −x, +y, −y, +z, −z
  at: vec2f, // from 0 to 1 over the face
  jx: vec2f, // change of `at` to the next pixel right, and up or down
  jy: vec2f,
  // The longest axis of the pixel's footprint on the sky, in the direction the grid is packed
  // closest here. Measured on the grid itself it would jump where two faces meet, since their
  // cells lean opposite ways there, and the haze would show a step.
  long: f32,
};

// Equi-angular cube map: a grid on it is even in atan(uv), not in uv, whose cells would shrink to
// under a third of the solid angle in the corners and crowd the stars there. The
// differentials follow by the quotient rule on uv = d.xy / |w| and the chain rule.
const PER_RADIAN: f32 = 2.0 / 3.14159265;
fn on_face(d: vec3f, dx: vec3f, dy: vec3f) -> OnFace {
  // The cube face: its axis component w, and the other two, for d and its differentials alike.
  let ad = abs(d);
  var o: OnFace;
  var w: vec3f; // (d, dx, dy) along the face's axis
  var uv: vec2f;
  var ux: vec2f;
  var uy: vec2f;
  if (ad.x >= ad.y && ad.x >= ad.z) {
    o.face = select(1.0, 0.0, d.x > 0.0);
    w = vec3f(d.x, dx.x, dy.x);
    uv = d.yz;
    ux = dx.yz;
    uy = dy.yz;
  } else if (ad.y >= ad.z) {
    o.face = select(3.0, 2.0, d.y > 0.0);
    w = vec3f(d.y, dx.y, dy.y);
    uv = d.xz;
    ux = dx.xz;
    uy = dy.xz;
  } else {
    o.face = select(5.0, 4.0, d.z > 0.0);
    w = vec3f(d.z, dx.z, dy.z);
    uv = d.xy;
    ux = dx.xy;
    uy = dy.xy;
  }
  let s = 1.0 / abs(w.x);
  uv *= s;
  let rate = PER_RADIAN * s / (1.0 + uv * uv);
  o.at = atan(uv) * PER_RADIAN + 0.5;
  o.jx = rate * (ux - uv * w.y * sign(w.x));
  o.jy = rate * (uy - uv * w.z * sign(w.x));
  let u2 = uv * uv;
  o.long = longest(dx, dy) * PER_RADIAN * (1.0 + u2.x + u2.y) / sqrt((1.0 + u2.x) * (1.0 + u2.y));
  return o;
}

// The stars in direction d (a unit vector) with ray differentials dx, dy. `pixel` is the angle
// (rad) an unlensed pixel covers, g the shift of the light, n the fine grid's cells across a
// cube face, `density` the chance of a star per cell, and `seed` picks the sky.
fn stars(d: vec3f, dx: vec3f, dy: vec3f, pixel: f32, g: f32, n: f32, density: f32, seed: f32) -> vec3f {
  let o = on_face(d, dx, dy);
  let unlensed = pixel * PER_RADIAN;
  let id = o.face * 17.0 + seed;
  // Fluxes are areas in each grid's own cells, hence the COARSER².
  let bright = STAR_FLUX * STAR_BRIGHTER / (STAR_COARSER * STAR_COARSER);
  let tint = shift_rgb(vec3f(1.05, 1.0, 1.1), g);
  return star_layer(o.at, o.jx, o.jy, o.long, unlensed, g, tint, n, density, STAR_FLUX, id)
    + star_layer(o.at, o.jx, o.jy, o.long, unlensed, g, tint, n / STAR_COARSER, density, bright, id + 101.0);
}

// How the sky direction d changes from this pixel to the next one right and up or down: dx and dy for
// `stars`. Across an edge, where only one of two neighbours is `on_sky`, that means nothing. There the
// other way serves, or what a pixel would cover without lensing. Call it where every pixel passes.
fn sky_footprint(d: vec3f, on_sky: bool, pixel: f32) -> mat2x3f {
  return footprint(d, select(0.0, 1.0, on_sky), pixel);
}

// The same for a direction on any of several things: `here` is a number for which one it is.
fn footprint(d: vec3f, here: f32, pixel: f32) -> mat2x3f {
  var dx = dpdxFine(d);
  var dy = dpdyFine(d);
  let edge_x = dpdxFine(here) != 0.0;
  let edge_y = dpdyFine(here) != 0.0;
  if (edge_x && edge_y) {
    let side = select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), abs(d.z) < 0.7);
    dx = normalize(cross(d, side)) * pixel;
    dy = cross(d, dx);
  } else if (edge_x) {
    dx = cross(d, dy);
  } else if (edge_y) {
    dy = cross(d, dx);
  }
  return mat2x3f(dx, dy);
}
