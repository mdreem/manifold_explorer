import { defineConfig } from "vitest/config";

// Relative base so the build works at https://<user>.github.io/<repo>/ without
// hard-coding the repository name.
export default defineConfig({
  base: "./",
  build: { target: "es2022" },
  test: {
    include: ["src/**/*.test.ts", "bench/*.test.mjs"],
    globalSetup: ["src/testing/gpu-setup.ts"],
    // The longest take some 2 s; on a busy machine the usual limit of 5 s stopped one by chance.
    testTimeout: 30_000,
  },
});
