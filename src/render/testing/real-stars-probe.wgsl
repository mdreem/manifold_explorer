// Runs the shipped sky of real stars for a list of directions, for real-stars.gpu.test.ts.
@group(0) @binding(1) var<storage, read> blackbody: array<vec4f>;
@group(0) @binding(4) var<storage, read> star_table: array<vec4f>;
#include "render/real-stars"

@group(0) @binding(2) var<storage, read> looks: array<vec4f>;  // direction and g, dx and pixel, dy
@group(0) @binding(3) var<storage, read_write> found: array<vec4f>;

@compute @workgroup_size(64)
fn look(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&found)) {
    return;
  }
  let i = 3u * id.x;
  found[id.x] = vec4f(real_stars(looks[i].xyz, looks[i + 1u].xyz, looks[i + 2u].xyz, looks[i + 1u].w, looks[i].w, true), 0.0);
}
