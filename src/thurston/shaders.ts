import { lightSnippets } from "../render/light";
import { resolveIncludes } from "../shell/wgsl/include";
import march from "./wgsl/march.wgsl?raw";

/** The full-screen Nil/Sol ray marcher. */
export const marchShader = resolveIncludes(march, lightSnippets);
