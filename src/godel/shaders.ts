import traced from "../people/wgsl/traced.wgsl?raw";
import { lightSnippets } from "../render/light";
import { resolveIncludes } from "../shell/wgsl/include";
import common from "./wgsl/common.wgsl?raw";
import garden from "./wgsl/garden.wgsl?raw";
import people from "./wgsl/people.wgsl?raw";
import view from "./wgsl/view.wgsl?raw";

export const snippets = {
  "godel/common": common,
  "godel/garden": garden,
  "godel/people": people,
  "people/traced": traced,
  ...lightSnippets,
} as const;

/** The full-screen pass that follows a ray for every pixel. */
export const viewShader = resolveIncludes(view, snippets);
