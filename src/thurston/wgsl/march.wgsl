// Ray marching in Nil or Sol (src/thurston/geometry.ts). Each pixel's ray follows the geodesic
// flow with RK4 in coordinates (position) and frame components (direction), steps by a
// fraction of the scene's distance bound, and is teleported back into the fundamental box by a
// lattice translation when it leaves, which changes only its position (Coulon et al. 2020).

struct Params {
  pos: vec4f,    // camera position x, y, z; geometry (0 Nil, 1 Sol)
  e1: vec4f,     // camera right, in frame components
  e2: vec4f,     // up
  e3: vec4f,     // back
  proj: vec4f,   // fx, fy, pixel angle, time
  basis: vec4f,  // xy lattice generators as matrix rows: b00, b01, b10, b11
  inv: vec4f,    // its inverse, rows
  scene: vec4f,  // box height, ball radius, arm length, arms on (1/0)
  march: vec4f,  // max steps, max step, fog density, hit epsilon
  look: vec4f,   // exposure, tint copies (1/0), shift colours by the boost (1/0), 0
  boost: vec4f,  // the observer's motion past the camera, in camera axes: γβ along it, γ
};

@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<storage, read> blackbody: array<vec4f>;

#include "render/light"
#include "render/hash"

struct VsOut {
  @builtin(position) clip: vec4f,
  @location(0) ndc: vec2f,
};

@vertex
fn vs(@builtin(vertex_index) i: u32) -> VsOut {
  let xy = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
  var o: VsOut;
  o.clip = vec4f(xy, 0.0, 1.0);
  o.ndc = xy;
  return o;
}

fn is_nil() -> bool {
  return P.pos.w < 0.5;
}

struct Flow {
  dp: vec3f,
  dt: vec3f,
};

fn flow(p: vec3f, t: vec3f) -> Flow {
  var f: Flow;
  if (is_nil()) {
    f.dp = vec3f(t.x, t.y, t.z + 0.5 * (p.x * t.y - p.y * t.x));
    f.dt = vec3f(-t.y * t.z, t.x * t.z, 0.0);
  } else {
    f.dp = vec3f(exp(-p.z) * t.x, exp(p.z) * t.y, t.z);
    f.dt = vec3f(-t.x * t.z, t.y * t.z, t.x * t.x - t.y * t.y);
  }
  return f;
}

// Left multiplication a·p.
fn mul(a: vec3f, p: vec3f) -> vec3f {
  if (is_nil()) {
    return vec3f(a.x + p.x, a.y + p.y, a.z + p.z + 0.5 * (a.x * p.y - a.y * p.x));
  }
  return vec3f(a.x + exp(-a.z) * p.x, a.y + exp(a.z) * p.y, a.z + p.z);
}

// A point in the box, and which translation of the lattice took it there, as whole numbers. That is the
// product of all that were applied: it does not depend on the way, so each copy has one of its own.
//   Nil: (c, m, n) for (m L, n L, ½ c L²).   Sol: (k, m, n) for (B (m, n), k h), B the generators.
struct Wrapped {
  p: vec3f,
  word: vec3f,
};

// The translation (0, 0, −k h) of Sol, applied to one that is (m, n) across: A^k (m, n), as it scales x and
// y by λ^k and λ^−k, and A = [[3, 1], [2, 1]] does that to the lattice (solLattice in src/thurston/geometry.ts).
fn sheared(across: vec2f, k: f32) -> vec2f {
  var w = across;
  for (var i = 0.0; i < abs(k); i += 1.0) {
    w = select(vec2f(w.x - w.y, 3.0 * w.y - 2.0 * w.x), vec2f(3.0 * w.x + w.y, 2.0 * w.x + w.y), k > 0.0);
  }
  return w;
}

// Takes a point that has left the box back into it. In Nil, moves across change the height, and in Sol
// moves in height change what is across: that one comes first.
fn wrap(ray: Wrapped) -> Wrapped {
  var p = ray.p;
  var word = ray.word;
  let h = P.scene.x;
  if (!is_nil()) {
    let k = round(p.z / h);
    if (k != 0.0) {
      p = mul(vec3f(0.0, 0.0, -k * h), p);
      word = vec3f(word.x - k, sheared(word.yz, k));
    }
  }
  let m = round(P.inv.x * p.x + P.inv.y * p.y);
  let n = round(P.inv.z * p.x + P.inv.w * p.y);
  if (m != 0.0 || n != 0.0) {
    if (is_nil()) {
      p = mul(vec3f(-m * P.basis.x, 0.0, 0.0), p);
      p = mul(vec3f(0.0, -n * P.basis.w, 0.0), p);
      word.x += n * (word.y - m) - m * word.z;
    } else {
      p = vec3f(p.x - (P.basis.x * m + P.basis.y * n), p.y - (P.basis.z * m + P.basis.w * n), p.z);
    }
    word -= vec3f(0.0, m, n);
  }
  if (is_nil()) {
    let k = round(p.z / h);
    p.z -= k * h;
    word.x -= 2.0 * k;
  }
  return Wrapped(p, word);
}

fn capsule(p: vec3f, axis: vec3f, len: f32, r: f32) -> f32 {
  let t = clamp(dot(p, axis), -len, len);
  return length(p - t * axis) - r;
}

// Scene distance in coordinates, and which object: 0 ball, 1/2/3 the x/y/z arms.
fn scene(p: vec3f) -> vec2f {
  var d = vec2f(length(p) - P.scene.y, 0.0);
  if (P.scene.w > 0.5) {
    let r = 0.3 * P.scene.y;
    // In Sol the arms do not lead to those of the next copies: they have to end inside the box.
    var len = vec2f(P.scene.z);
    if (!is_nil()) {
      let side = vec2f(max(abs(P.inv.x), abs(P.inv.z)), max(abs(P.inv.y), abs(P.inv.w)));
      len = clamp(0.49 / side - r, vec2f(0.0), len);
    }
    let dx = capsule(p, vec3f(1.0, 0.0, 0.0), len.x, r);
    let dy = capsule(p, vec3f(0.0, 1.0, 0.0), len.y, r);
    let dz = capsule(p, vec3f(0.0, 0.0, 1.0), min(P.scene.z, 0.45 * P.scene.x), r);
    if (dx < d.x) { d = vec2f(dx, 1.0); }
    if (dy < d.x) { d = vec2f(dy, 2.0); }
    if (dz < d.x) { d = vec2f(dz, 3.0); }
  }
  return d;
}

// Frame components of the scene gradient: e_k(f) = ∇f · e_k(p).
fn normal(p: vec3f) -> vec3f {
  let h = 1e-3;
  let g = vec3f(
    scene(p + vec3f(h, 0.0, 0.0)).x - scene(p - vec3f(h, 0.0, 0.0)).x,
    scene(p + vec3f(0.0, h, 0.0)).x - scene(p - vec3f(0.0, h, 0.0)).x,
    scene(p + vec3f(0.0, 0.0, h)).x - scene(p - vec3f(0.0, 0.0, h)).x,
  );
  var n: vec3f;
  if (is_nil()) {
    n = vec3f(g.x - 0.5 * p.y * g.z, g.y + 0.5 * p.x * g.z, g.z);
  } else {
    n = vec3f(exp(-p.z) * g.x, exp(p.z) * g.y, g.z);
  }
  return normalize(n);
}

fn shade(c: vec3f) -> vec4f {
  let mapped = vec3f(1.0) - exp(-c * P.look.x);
  return vec4f(pow(mapped, vec3f(1.0 / 2.2)), 1.0);
}

@fragment
fn fs(in: VsOut) -> @location(0) vec4f {
  // The pixel's direction as a moving observer sees it, taken back to the frame at rest: the
  // inverse of aberrate() in src/math/boost.ts. The light's shift is 1 / (γ − γβ·seen).
  let seen = normalize(vec3f(in.ndc.x / P.proj.x, in.ndc.y / P.proj.y, -1.0));
  let u = P.boost.xyz;
  let along = dot(u, seen);
  let v = normalize(seen + u * (along / (P.boost.w + 1.0) - 1.0));
  let g = select(1.0, 1.0 / (P.boost.w - along), P.look.z > 0.5);
  var t = normalize(v.x * P.e1.xyz + v.y * P.e2.xyz + v.z * P.e3.xyz);
  var p = P.pos.xyz;
  var word = vec3f(0.0);
  var travelled = 0.0;
  let sky = vec3f(0.015, 0.018, 0.03);
  let steps = i32(P.march.x);
  for (var i = 0; i < steps; i++) {
    let d = scene(p);
    if (d.x < P.march.w) {
      let n = normal(p);
      let lambert = max(dot(n, -t), 0.0);
      var base = vec3f(0.85, 0.82, 0.75);
      if (d.y == 1.0) { base = vec3f(0.9, 0.25, 0.2); }
      if (d.y == 2.0) { base = vec3f(0.25, 0.8, 0.3); }
      if (d.y == 3.0) { base = vec3f(0.3, 0.45, 0.95); }
      if (P.look.y > 0.5 && d.y == 0.0) {
        base = mix(base, 0.3 + 0.7 * hash3(word * 7.31 + 1.7), 0.6);
      }
      let lit = base * (0.12 + 0.88 * lambert);
      let fog = exp(-P.march.z * travelled);
      return shade(shift_display(mix(sky, lit, fog), g));
    }
    let h = clamp(0.5 * d.x, 0.5 * P.march.w, P.march.y);
    let k1 = flow(p, t);
    let k2 = flow(p + 0.5 * h * k1.dp, t + 0.5 * h * k1.dt);
    let k3 = flow(p + 0.5 * h * k2.dp, t + 0.5 * h * k2.dt);
    let k4 = flow(p + h * k3.dp, t + h * k3.dt);
    p += (h / 6.0) * (k1.dp + 2.0 * k2.dp + 2.0 * k3.dp + k4.dp);
    t = normalize(t + (h / 6.0) * (k1.dt + 2.0 * k2.dt + 2.0 * k3.dt + k4.dt));
    let w = wrap(Wrapped(p, word));
    p = w.p;
    word = w.word;
    travelled += h;
    if (exp(-P.march.z * travelled) < 0.01) {
      break;
    }
  }
  return shade(shift_display(sky, g));
}
