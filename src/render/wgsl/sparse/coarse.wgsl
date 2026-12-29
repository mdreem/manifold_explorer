// Fewer rays while the view moves. Where the sparse ones give the rest nothing is lost. Only where each pixel needs a
// ray of its own, some take theirs from the pixels beside them. How many is P.more.w, as in src/render/pace.ts:
//   0  none
//   1  every second pixel, as on a chessboard
//   2  three of four
//   3  fifteen of sixteen: the sparse rays are all there are
const CHESSBOARD = 1;
const SPARSE_ONLY = 3;

// The rays followed for levels 1 and 2, without gaps: a graphics card works in groups of threads that wait for their
// slowest member, so skipping pixels in a full picture would save next to nothing.
@group(0) @binding(20) var some: texture_2d<f32>;

fn level() -> i32 {
  return i32(P.more.w);
}

// The pixel that the ray at `n` there belongs to.
fn chosen(n: vec2i) -> vec2i {
  if (level() == CHESSBOARD) {
    return vec2i(2 * n.x + (n.y & 1), n.y);
  }
  return 2 * n;
}

// The ray of the chosen pixel `at`.
fn known(at: vec2i) -> vec4f {
  let last = vec2i(textureDimensions(some)) - 1;
  var n = at / 2;
  if (level() == CHESSBOARD) {
    n = vec2i((at.x - (at.y & 1)) / 2, at.y);
  }
  return textureLoad(some, clamp(n, vec2i(0), last), 0);
}

// How unlike two rays are.
fn unlike(a: vec4f, b: vec4f) -> f32 {
  return select(distance(a.xyz, b.xyz), 2.0, a.w != b.w);
}

// The ray of a pixel from four known ones round it: their mean if they are close, else the one most like the others.
fn between(rays: array<vec4f, 4>, weights: vec4f) -> vec4f {
  var best = 0;
  var least = 1e9;
  var most = 0.0;
  var sum = vec3f(0.0);
  for (var i = 0; i < 4; i++) {
    var off = 0.0;
    for (var j = 0; j < 4; j++) {
      let d = unlike(rays[i], rays[j]);
      off += weights[j] * d;
      most = max(most, d);
    }
    if (off < least) {
      least = off;
      best = i;
    }
    sum += weights[i] * rays[i].xyz;
  }
  if (most < EDGE_JUMP && has_direction(i32(rays[0].w))) {
    return vec4f(sum / sqrt(dot(sum, sum)), rays[0].w);
  }
  return rays[best];
}

fn borrowed(at: vec2i) -> vec4f {
  if (level() == SPARSE_ONLY) {
    let cell = at / SPARSE + 1;
    let t = vec2f(at % SPARSE) / f32(SPARSE);
    return between(
      array(
        textureLoad(sparse, cell, 0),
        textureLoad(sparse, cell + vec2i(1, 0), 0),
        textureLoad(sparse, cell + vec2i(0, 1), 0),
        textureLoad(sparse, cell + 1, 0),
      ),
      vec4f((1.0 - t.x) * (1.0 - t.y), t.x * (1.0 - t.y), (1.0 - t.x) * t.y, t.x * t.y),
    );
  }
  if (level() == CHESSBOARD) {
    if (((at.x + at.y) & 1) == 0) {
      return known(at);
    }
    return between(
      array(known(at - vec2i(1, 0)), known(at + vec2i(1, 0)), known(at - vec2i(0, 1)), known(at + vec2i(0, 1))),
      vec4f(0.25),
    );
  }
  let odd = at & vec2i(1);
  let near = at - odd;
  return between(
    array(known(near), known(near + 2 * vec2i(odd.x, 0)), known(near + 2 * vec2i(0, odd.y)), known(near + 2 * odd)),
    vec4f(0.25),
  );
}

// How far the direction is from the next pixel's on one side. Pixels with the same borrowed ray seem to have no distance,
// and would show the sky between the stars, darker than it is on average. The next ray that was followed tells more.
fn spread(at: vec2i, ray: vec4f, found: vec3f, side: vec2i) -> vec3f {
  if (dot(found, found) > 0.0) {
    return found;
  }
  let last = vec2i(textureDimensions(rays)) - 1;
  let gap = select(2, SPARSE, level() == SPARSE_ONLY);
  let ahead = textureLoad(rays, min(at + gap * side, last), 0);
  let behind = textureLoad(rays, max(at - gap * side, vec2i(0)), 0);
  if (ahead.w == ray.w && any(ahead.xyz != ray.xyz)) {
    return ahead.xyz - ray.xyz;
  }
  if (behind.w == ray.w) {
    return ray.xyz - behind.xyz;
  }
  return found;
}
