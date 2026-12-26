struct Thing {
  model: mat4x4f, // object -> world, an isometry of the space
  tint: vec4f,    // rgb, brightness
  size: vec4f,    // scale, share of the prunable cards that are drawn, how much nearer in depth,
                  // angle by which its wheels have turned
  motion: vec4f,  // velocity in units of c, in camera axes; only flat space has moving things
};

// The same as in src/scenery/tree.ts.
const PRUNE_MARGIN = 1.15;

@group(2) @binding(0) var<storage, read> things: array<Thing>;

struct VsIn {
  @location(0) pos: vec3f,
  @location(1) normal: vec4f,  // w: 1 for a part of a wheel
  @location(2) uv: vec2f,
  @location(3) surface: vec4u, // layer, shade, tint, rank
  @location(4) root: vec3f,    // where a card is attached; the middle of a wheel
};

// Stochastic pruning (Cook, Halstead, Planck and Ryu 2007): far away only the cards of low rank
// are drawn, and they grow so that together they cover the same area. A card shrinks away before
// it is left out, so nothing jumps when you come nearer.
fn pruned(pos: vec3f, root: vec3f, rank: f32, keep: f32) -> vec3f {
  let size = (1.0 - smoothstep(keep, PRUNE_MARGIN * keep, rank)) / sqrt(keep);
  return root + (pos - root) * size;
}
