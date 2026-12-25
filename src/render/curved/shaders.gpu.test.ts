import { describe, expect, it } from "vitest";
import { hasGpu, shaderErrors } from "../../testing/gpu";
import { curvedShader, groundShader, skinnedShader, skyShader, texturedShader } from "./shaders";

describe.skipIf(!hasGpu)("shaders of the curved renderer", () => {
  it.each([
    ["curved", curvedShader],
    ["skinned", skinnedShader],
    ["textured", texturedShader],
    ["ground", groundShader],
    ["sky", skyShader],
  ])("%s compiles", async (_, code) => {
    expect(await shaderErrors(code)).toEqual([]);
  });
});
