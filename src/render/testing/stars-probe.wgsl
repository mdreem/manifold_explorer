// Runs the shipped sky for a list of directions, for stars.gpu.test.ts.
@group(0) @binding(1) var<storage, read> blackbody: array<vec4f>;
#include "render/stars"

@group(0) @binding(2) var<storage, read> looks: array<vec4f>;  // direction, dx, dy
@group(0) @binding(3) var<storage, read_write> found: array<vec4f>;

@compute @workgroup_size(64)
fn haze(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&found)) {
    return;
  }
  let i = 3u * id.x;
  // So few stars that none is hit: what is left is the glow of those that merged.
  const FEW = 1e-9;
  found[id.x] = vec4f(stars(looks[i].xyz, looks[i + 1u].xyz, looks[i + 2u].xyz, 1e-3, 1.0, 300.0, FEW, 3.0) / FEW, 0.0);
}
