// Follows a list of rays with the shipped code, for trace.gpu.test.ts.
#include "noise/common"

@group(0) @binding(1) var<storage, read> ways: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> found: array<vec4f>;

#include "noise/trace"

@compute @workgroup_size(64)
fn probe(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&ways)) {
    return;
  }
  let seen = follow(P.cam.xyz, unit(ways[id.x].xyz));
  found[id.x] = vec4f(seen.where_, f32(seen.what));
}
