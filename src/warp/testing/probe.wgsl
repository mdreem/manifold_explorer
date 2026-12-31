// Follows a list of rays with the shipped code, for trace.gpu.test.ts.
#include "warp/common"
#include "warp/motion"

@group(0) @binding(1) var<storage, read> starts: array<vec4f>;  // q
@group(0) @binding(2) var<storage, read_write> found: array<vec4f>;

#include "warp/scene"
#include "warp/trace"

@compute @workgroup_size(64)
fn probe(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&starts)) {
    return;
  }
  follow(Ray(P.cam.xyz, starts[id.x].xyz));
  found[3u * id.x] = vec4f(seen.q, seen.sent);
  found[3u * id.x + 1u] = vec4f(seen.at, f32(seen.what));
  found[3u * id.x + 2u] = seen.crossed;
}
