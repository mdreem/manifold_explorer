import { describe, expect, it } from "vitest";
import { hasGpu, shaderErrors } from "../../testing/gpu";
import { daySkyShader } from "./spectral-sky";
import {
  curvedShader,
  groundShader,
  skinnedCasterShader,
  skinnedShader,
  skyShader,
  texturedCasterShader,
  texturedShader,
} from "./shaders";

describe.skipIf(!hasGpu)("shaders of the curved renderer", () => {
  it.each([
    ["curved", curvedShader],
    ["skinned", skinnedShader],
    ["textured", texturedShader],
    ["ground", groundShader],
    ["sky", skyShader],
    ["day sky", daySkyShader],
    ["shadows of figures", skinnedCasterShader],
    ["shadows of trees and houses", texturedCasterShader],
  ])("%s compiles", async (_, code) => {
    expect(await shaderErrors(code)).toEqual([]);
  });
});
