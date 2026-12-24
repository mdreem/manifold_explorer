#include "wormhole/common"

// Table entry i: the ray leaving the camera at α = π i / (N − 1) to the direction of
// increasing ℓ. Three vec4s per entry:
//   [3i]     sky angle in its plane, side it ends on (+1, −1; 0 trapped), number of times it
//            passes the object's shell ℓ = ℓ_obj (0, 1 or 2), unused;
//   [3i + 1] its first pass, as `straighten` gives it;
//   [3i + 2] its second pass.
// A pass is where the ray comes closest to the shell: where it crosses it, or where it starts
// or turns back just short of it, since the object sticks out of its shell on both sides. ℓ
// turns round at most once along a ray, so there are at most two.
@group(0) @binding(1) var<storage, read_write> table: array<vec4f>;

// The ray at y, a distance `run` from the camera, as a straight line in the cone (see `cone`):
// φ, its heading, its signed distance from the apex, and where the camera is along it.
fn straighten(y: vec3f, run: f32) -> vec4f {
  let k = cone();
  let out = sign(P.look.z);
  let away = select(PI - y.z, y.z, out > 0.0);
  let r = k.y + out * (y.x - P.look.z);
  return vec4f(y.y, k.x * y.y + away, r * sin(away), r * cos(away) - run);
}

@compute @workgroup_size(64)
fn build(@builtin(global_invocation_id) id: vec3u) {
  let n = u32(P.trace.w);
  if (id.x >= n) {
    return;
  }
  let alpha0 = PI * f32(id.x) / f32(n - 1u);
  var y = vec3f(P.cam.w, 0.0, alpha0);
  let far = P.trace.z;
  let steps = i32(P.trace.y);
  let watch = P.obj.w > 0.0;
  let reach = AIR_TOP * P.obj.w;
  let lo = P.look.z;
  var out = vec2f(0.0, 0.0);
  var hits = 0u;
  var pass1 = vec4f(0.0);
  var pass2 = vec4f(0.0);
  var run = 0.0;
  if (watch && abs(y.x - lo) < reach && (y.x - lo) * cos(y.z) >= 0.0) {
    // Starts next to the shell, heading away from it.
    pass1 = straighten(y, 0.0);
    hits = 1u;
  }
  for (var i = 0; i < steps; i++) {
    let c = cos(y.z);
    if (y.x > far && c > 0.0) {
      out = vec2f(y.y + y.z, 1.0);
      break;
    }
    if (y.x < -far && c < 0.0) {
      out = vec2f(y.y + PI - y.z, -1.0);
      break;
    }
    // Inside Dneg's cylinder r is constant, so the ray winds along a helix of constant α: follow
    // it to the end in one go. In small steps, a long throat or a ray going nearly sideways
    // would use up all the steps in here and come out black.
    let end = sign(c) * P.shape.z;
    if (P.shape.x > 0.5 && abs(y.x) < P.shape.z - 1e-4 * P.shape.y && abs(c) > 1e-7) {
      let length = (end - y.x) / c;
      y = vec3f(end, y.y + length * sin(y.z) / P.shape.y, y.z);
      run += length;
      continue;
    }
    let h = P.trace.x * max(radius(y.x).x, P.shape.y);
    let k1 = deriv(y);
    let k2 = deriv(y + 0.5 * h * k1);
    let k3 = deriv(y + 0.5 * h * k2);
    let k4 = deriv(y + h * k3);
    let prev = y;
    y += (h / 6.0) * (k1 + 2.0 * k2 + 2.0 * k3 + k4);
    run += h;
    if (watch && hits < 2u) {
      let before = prev.x - lo;
      let after = y.x - lo;
      var at = vec4f(0.0);
      var passed = false;
      if (before * after <= 0.0 && before != after && before != 0.0) {
        // Crossed the shell during this step: interpolate to it.
        let f = before / (before - after);
        at = straighten(mix(prev, y, f), run - (1.0 - f) * h);
        passed = true;
      } else if (abs(after) < reach && before * c < 0.0 && after * cos(y.z) >= 0.0) {
        // Turned back just short of it.
        at = straighten(y, run);
        passed = true;
      }
      if (passed) {
        if (hits == 0u) {
          pass1 = at;
        } else {
          pass2 = at;
        }
        hits += 1u;
      }
    }
  }
  table[3u * id.x] = vec4f(out, f32(hits), 0.0);
  table[3u * id.x + 1u] = pass1;
  table[3u * id.x + 2u] = pass2;
}
