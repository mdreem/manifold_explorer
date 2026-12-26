import hash from "./wgsl/hash.wgsl?raw";
import light from "./wgsl/light.wgsl?raw";
import stars from "./wgsl/stars.wgsl?raw";

/**
 * WGSL snippets for the ray tracers: colour and shifts of light, and a sky of point stars and
 * random numbers; see src/render/wgsl/.
 */
export const lightSnippets = {
  "render/hash": hash,
  "render/light": light,
  "render/stars": stars,
} as const;
