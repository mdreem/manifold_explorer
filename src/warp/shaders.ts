import { lightSnippets } from "../render/light";
import { resolveIncludes } from "../shell/wgsl/include";
import common from "./wgsl/common.wgsl?raw";
import arrival from "./wgsl/motion-arrival.wgsl?raw";
import steady from "./wgsl/motion-steady.wgsl?raw";
import scene from "./wgsl/scene.wgsl?raw";
import trace from "./wgsl/trace.wgsl?raw";
import view from "./wgsl/view.wgsl?raw";

const shared = {
  "warp/common": common,
  "warp/scene": scene,
  "warp/trace": trace,
  ...lightSnippets,
} as const;

/** What the shaders are made of, for a bubble at constant speed and for one that arrives and stops. */
export const snippets = { ...shared, "warp/motion": steady } as const;
export const arrivalSnippets = { ...shared, "warp/motion": arrival } as const;

/** The full-screen pass that traces a ray for every pixel. */
export const viewShader = resolveIncludes(view, snippets);
export const arrivalShader = resolveIncludes(view, arrivalSnippets);
