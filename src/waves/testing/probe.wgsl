// Follows a list of rays with the shipped code, for trace.gpu.test.ts.
#include "waves/common"

@group(0) @binding(1) var<storage, read> starts: array<vec4f>;  // directions
@group(0) @binding(3) var<storage, read_write> found: array<vec4f>;

#include "waves/trace"

@compute @workgroup_size(64)
fn probe(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&starts)) {
    return;
  }
  let d = starts[id.x].xyz;
  let seen = trace(d);
  found[2u * id.x] = vec4f(seen.origin, seen.frequency);
  found[2u * id.x + 1u] = vec4f(wave_shift(d, vec2f(P.theta.w, P.phi.w)), 0.0);
}
