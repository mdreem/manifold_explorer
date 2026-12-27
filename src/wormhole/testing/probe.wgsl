// Runs the view's table lookups for a list of rays, for table.gpu.test.ts.
#include "wormhole/common"

@group(0) @binding(1) var<storage, read> table: array<vec4f>;
@group(0) @binding(2) var<storage, read> rays: array<vec2f>;  // α, ψ
@group(0) @binding(3) var<storage, read_write> found: array<vec4f>;

#include "wormhole/lookup"

@compute @workgroup_size(64)
fn probe(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&rays)) {
    return;
  }
  let ray = rays[id.x];
  let n = P.cam.xyz;
  let t = vec3f(0.0, cos(ray.y), sin(ray.y));
  var hit = vec4f(0.0);
  // On how many of its passes the ray goes through the planet's air or the planet.
  var close = 0.0;
  if (P.obj.w > 0.0) {
    for (var i = 1u; i <= passes(ray.x) && hit.w == 0.0; i++) {
      if (seen_better(ray.x, i, n, t)) {
        continue;
      }
      let by = pass_by(ray.x, i);
      let line = line_past(by, n, t);
      close += select(0.0, 1.0, dot(line.q, line.q) < AIR_TOP * AIR_TOP);
      hit = strike(by, n, t);
    }
  }
  found[2u * id.x] = vec4f(sky_angle(ray.x), close);
  found[2u * id.x + 1u] = hit;
}
