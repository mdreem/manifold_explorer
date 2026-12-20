import light from "./wgsl/light.wgsl?raw";

/** WGSL snippets for colour and shifts of light; see src/render/wgsl/light.wgsl. */
export const lightSnippets = { "render/light": light } as const;
