import { resolveIncludes } from "../../shell/wgsl/include";
import { relativitySnippets } from "../../relativity/snippets";
import { lightSnippets } from "../light";
import curved from "./wgsl/curved.wgsl?raw";
import ground from "./wgsl/ground.wgsl?raw";
import lay from "./wgsl/lay.wgsl?raw";
import scene from "./wgsl/scene.wgsl?raw";
import skinned from "./wgsl/skinned.wgsl?raw";
import sky from "./wgsl/sky.wgsl?raw";
import textured from "./wgsl/textured.wgsl?raw";
import s3Project from "./wgsl/s3-project.wgsl?raw";

/** WGSL snippets shared by the cases that render constant-curvature spaces. */
export const curvedSnippets = {
  "curved/project": s3Project,
  "curved/scene": scene,
  "curved/lay": lay,
  ...lightSnippets,
  ...relativitySnippets,
} as const;

export const curvedShader = resolveIncludes(curved, curvedSnippets);
export const skinnedShader = resolveIncludes(skinned, curvedSnippets);
export const texturedShader = resolveIncludes(textured, curvedSnippets);
export const skyShader = resolveIncludes(sky, curvedSnippets);
export const groundShader = resolveIncludes(ground, curvedSnippets);
