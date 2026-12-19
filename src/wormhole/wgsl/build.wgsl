#include "wormhole/common"

// Table entry i: the ray leaving the camera at α = π i / (N − 1) to the direction of
// increasing ℓ. Stores the sky angle in its plane and the side it ends on (+1, −1; 0 trapped).
@group(0) @binding(1) var<storage, read_write> table: array<vec2f>;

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
  var out = vec2f(0.0, 0.0);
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
    y += (h / 6.0) * (k1 + 2.0 * k2 + 2.0 * k3 + k4);
  }
  table[id.x] = out;
}
