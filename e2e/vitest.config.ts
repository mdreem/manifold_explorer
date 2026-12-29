import { defineConfig } from "vitest/config";

/** Tests that need a browser: `npm run test:shell`. */
export default defineConfig({
  test: {
    root: "e2e",
    include: ["**/*.test.ts"],
    maxConcurrency: 10,
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
