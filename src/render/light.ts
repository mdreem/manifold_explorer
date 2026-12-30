import hash from "./wgsl/hash.wgsl?raw";
import light from "./wgsl/light.wgsl?raw";
import quarters from "./wgsl/quarters.wgsl?raw";
import coarse from "./wgsl/sparse/coarse.wgsl?raw";
import edges from "./wgsl/sparse/edges.wgsl?raw";
import fill from "./wgsl/sparse/fill.wgsl?raw";
import passes from "./wgsl/sparse/passes.wgsl?raw";
import realStars from "./wgsl/real-stars.wgsl?raw";
import stars from "./wgsl/stars.wgsl?raw";

/**
 * WGSL snippets for the ray tracers: colour and shifts of light, and a sky of point stars and
 * random numbers; see src/render/wgsl/.
 */
export const lightSnippets = {
  "render/hash": hash,
  "render/light": light,
  "render/quarters": quarters,
  "render/real-stars": realStars,
  "render/stars": stars,
} as const;

/** What a world needs besides to be drawn by a `SparseRayPass`; see src/render/wgsl/sparse/passes.wgsl. */
export const sparseSnippets = {
  "sparse/coarse": coarse,
  "sparse/edges": edges,
  "sparse/fill": fill,
  "sparse/passes": passes,
} as const;
