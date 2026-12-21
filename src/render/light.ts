import light from "./wgsl/light.wgsl?raw";
import stars from "./wgsl/stars.wgsl?raw";

/**
 * WGSL snippets for the ray tracers: colour and shifts of light, and a sky of point stars; see
 * src/render/wgsl/light.wgsl and stars.wgsl.
 */
export const lightSnippets = { "render/light": light, "render/stars": stars } as const;
