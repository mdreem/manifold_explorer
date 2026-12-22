import { defineConfig } from "vitest/config";

// Relative base so the build works at https://<user>.github.io/<repo>/ without
// hard-coding the repository name.
export default defineConfig({
  base: "./",
  build: { target: "es2022" },
  test: { include: ["src/**/*.test.ts"], globalSetup: ["src/testing/gpu-setup.ts"] },
});
