import { lightSnippets } from "../render/light";
import { resolveIncludes } from "../shell/wgsl/include";
import common from "./wgsl/common.wgsl?raw";
import ground from "./wgsl/ground.wgsl?raw";
import shift from "./wgsl/shift.wgsl?raw";
import trace from "./wgsl/trace.wgsl?raw";
import view from "./wgsl/view.wgsl?raw";

export const snippets = {
  "neutron/common": common,
  "neutron/ground": ground,
  "neutron/shift": shift,
  "neutron/trace": trace,
  ...lightSnippets,
} as const;

/** The full-screen pass that traces a ray for every pixel. */
export const viewShader = resolveIncludes(view, snippets);
