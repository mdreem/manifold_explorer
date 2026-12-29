import { lightSnippets, sparseSnippets } from "../render/light";
import { resolveIncludes } from "../shell/wgsl/include";
import common from "./wgsl/common.wgsl?raw";
import fog from "./wgsl/fog.wgsl?raw";
import galaxies from "./wgsl/galaxies.wgsl?raw";
import trace from "./wgsl/trace.wgsl?raw";
import view from "./wgsl/view.wgsl?raw";
import wall from "./wgsl/wall.wgsl?raw";

export const snippets = {
  "noise/common": common,
  "noise/galaxies": galaxies,
  "noise/trace": trace,
  ...lightSnippets,
  ...sparseSnippets,
} as const;

/** The passes of a `SparseRayPass`. */
export const viewShader = resolveIncludes(view, snippets);
/** The light on the wall. */
export const wallShader = resolveIncludes(wall, snippets);
/** The dips and bumps as fog. */
export const fogShader = resolveIncludes(fog, snippets);
