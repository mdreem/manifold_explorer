import { describe, expect, it } from "vitest";
import { hasGpu, shaderErrors } from "../testing/gpu";
import { viewShader } from "./shaders";

describe.skipIf(!hasGpu)("the wormhole's view shader", () => {
  it("compiles", async () => {
    expect(await shaderErrors(viewShader)).toEqual([]);
  });
});
