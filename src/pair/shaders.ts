import { lightSnippets } from "../render/light";
import { resolveIncludes } from "../shell/wgsl/include";
import common from "./wgsl/common.wgsl?raw";
import edges from "./wgsl/edges.wgsl?raw";
import fill from "./wgsl/fill.wgsl?raw";
import passes from "./wgsl/passes.wgsl?raw";
import trace from "./wgsl/trace.wgsl?raw";
import view from "./wgsl/view.wgsl?raw";

export const snippets = {
  "pair/common": common,
  "pair/edges": edges,
  "pair/fill": fill,
  "pair/passes": passes,
  "pair/trace": trace,
  ...lightSnippets,
} as const;

/** The full-screen pass that traces a ray for every pixel. */
export const viewShader = resolveIncludes(view, snippets);
