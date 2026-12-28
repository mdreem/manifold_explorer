import { lightSnippets } from "../render/light";
import { resolveIncludes } from "../shell/wgsl/include";
import common from "./wgsl/common.wgsl?raw";
import trace from "./wgsl/trace.wgsl?raw";
import view from "./wgsl/view.wgsl?raw";

export const snippets = {
  "waves/common": common,
  "waves/trace": trace,
  ...lightSnippets,
} as const;

/** The full-screen pass that follows a ray of light for every pixel. */
export const viewShader = resolveIncludes(view, snippets);
