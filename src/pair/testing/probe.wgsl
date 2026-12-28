// Follows a list of rays with the shipped code, for trace.gpu.test.ts.
#include "pair/common"

@group(0) @binding(1) var<storage, read> ways: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> found: array<vec4f>;

#include "pair/trace"

@compute @workgroup_size(64)
fn probe(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&ways)) {
    return;
  }
  let seen = follow(P.cam.xyz, ways[id.x].xyz);
  found[id.x] = vec4f(seen.sky, f32(seen.what));
}
