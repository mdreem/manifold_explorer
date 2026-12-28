// Follows a list of rays with the shipped code, for trace.gpu.test.ts.
#include "neutron/common"

@group(0) @binding(1) var<storage, read> starts: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> found: array<vec4f>;

#include "neutron/trace"
#include "neutron/shift"

@compute @workgroup_size(64)
fn probe(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&starts)) {
    return;
  }
  let q = starts[id.x].xyz;
  let seen = follow(q);
  found[2u * id.x] = vec4f(seen.d, select(0.0, 1.0, seen.hit));
  found[2u * id.x + 1u] = vec4f(seen.delay, ground_shift(q, seen.d), 0.0, 0.0);
}
