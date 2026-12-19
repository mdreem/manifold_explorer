import { resolveIncludes } from "../../shell/wgsl/include";
import curved from "./wgsl/curved.wgsl?raw";
import s3Project from "./wgsl/s3-project.wgsl?raw";

/** WGSL snippets shared by the cases that render constant-curvature spaces. */
export const curvedSnippets = {
  "curved/project": s3Project,
} as const;

export const curvedShader = resolveIncludes(curved, curvedSnippets);
