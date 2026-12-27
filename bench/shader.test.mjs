import { expect, it } from "vitest";
import { kerrShader } from "../src/bh/shaders";
import { referenceShader, wholeShader } from "./shader.mjs";

const code = (s) => s.replace(/\/\/.*$/gm, "").replace(/\s+/g, " ");

it("the benchmark measures the shader that the app ships", () => {
  expect(code(wholeShader())).toBe(code(kerrShader));
});

it("the benchmark's reference still finds the short cuts to switch off", () => {
  expect(referenceShader()).not.toBe(wholeShader());
});
