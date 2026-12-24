import { lightSnippets } from "../render/light";
import { resolveIncludes } from "../shell/wgsl/include";
import build from "./wgsl/build.wgsl?raw";
import common from "./wgsl/common.wgsl?raw";
import lookup from "./wgsl/lookup.wgsl?raw";
import planet from "./wgsl/planet.wgsl?raw";
import view from "./wgsl/view.wgsl?raw";

export const snippets = {
  "wormhole/common": common,
  "wormhole/lookup": lookup,
  "wormhole/planet": planet,
  ...lightSnippets,
} as const;

/** The compute pass that fills the ray table. */
export const buildShader = resolveIncludes(build, snippets);
/** The full-screen pass that reads it. */
export const viewShader = resolveIncludes(view, snippets);
