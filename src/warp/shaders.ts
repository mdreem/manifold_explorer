import { lightSnippets } from "../render/light";
import { resolveIncludes } from "../shell/wgsl/include";
import common from "./wgsl/common.wgsl?raw";
import scene from "./wgsl/scene.wgsl?raw";
import trace from "./wgsl/trace.wgsl?raw";
import view from "./wgsl/view.wgsl?raw";

export const snippets = {
  "warp/common": common,
  "warp/scene": scene,
  "warp/trace": trace,
  ...lightSnippets,
} as const;

/** The full-screen pass that traces a ray for every pixel. */
export const viewShader = resolveIncludes(view, snippets);
