import { lightSnippets, sparseSnippets } from "../render/light";
import { resolveIncludes } from "../shell/wgsl/include";
import common from "./wgsl/common.wgsl?raw";
import trace from "./wgsl/trace.wgsl?raw";
import view from "./wgsl/view.wgsl?raw";

export const snippets = {
  "pair/common": common,
  "pair/trace": trace,
  ...lightSnippets,
  ...sparseSnippets,
} as const;

/** The full-screen pass that traces a ray for every pixel. */
export const viewShader = resolveIncludes(view, snippets);
