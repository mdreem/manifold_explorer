import { lightSnippets } from "../render/light";
import { resolveIncludes } from "../shell/wgsl/include";
import kerr from "./wgsl/kerr.wgsl?raw";

/** The full-screen Kerr–Schild ray tracer. */
export const kerrShader = resolveIncludes(kerr, lightSnippets);
