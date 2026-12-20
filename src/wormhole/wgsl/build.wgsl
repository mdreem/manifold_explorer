#include "wormhole/common"

// Table entry i: the ray leaving the camera at α = π i / (N − 1) to the direction of
// increasing ℓ. Two vec4s per entry:
//   [2i]     sky angle in its plane, side it ends on (+1, −1; 0 trapped), φ and α where it first
//            crosses the object's shell ℓ = ℓ_obj;
//   [2i + 1] φ and α at a second crossing, the number of crossings (0, 1 or 2), unused.
// A ray crosses that shell at most twice: once on the way in, once after turning back out.
@group(0) @binding(1) var<storage, read_write> table: array<vec4f>;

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
  let lo = P.look.z;
  var out = vec2f(0.0, 0.0);
  var hits = 0u;
  var c1 = vec2f(0.0);
  var c2 = vec2f(0.0);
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
    let h = P.trace.x * max(radius(y.x).x, P.shape.y);
    let k1 = deriv(y);
    let k2 = deriv(y + 0.5 * h * k1);
    let k3 = deriv(y + 0.5 * h * k2);
    let k4 = deriv(y + h * k3);
    let prev = y;
    y += (h / 6.0) * (k1 + 2.0 * k2 + 2.0 * k3 + k4);
    if (watch && hits < 2u && (prev.x - lo) * (y.x - lo) <= 0.0 && prev.x != y.x) {
      // Crossed the shell during this step: interpolate φ and α to it.
      let f = (lo - prev.x) / (y.x - prev.x);
      let at = mix(prev.yz, y.yz, f);
      if (hits == 0u) {
        c1 = at;
      } else {
        c2 = at;
      }
      hits += 1u;
    }
  }
  table[2u * id.x] = vec4f(out, c1);
  table[2u * id.x + 1u] = vec4f(c2, f32(hits), 0.0);
}
