import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    hasGpu: boolean;
  }
}

/**
 * Looks for a WebGPU adapter once per run. Without one the GPU tests are skipped, loudly;
 * REQUIRE_GPU=1 (set in CI) makes that a failure, so they cannot go missing unnoticed.
 */
export default async function setup(project: TestProject): Promise<void> {
  let reason = "no adapter found";
  let found = false;
  try {
    const { create } = await import("webgpu");
    const adapter = await create([]).requestAdapter();
    found = adapter !== null;
    if (adapter) console.log(`GPU tests run on: ${adapter.info.description}`);
  } catch (e) {
    reason = String(e);
  }
  if (!found) {
    const message = `GPU tests need a graphics driver (${reason}); see src/testing/gpu.ts`;
    if (process.env.REQUIRE_GPU) throw new Error(message);
    console.warn(`SKIPPED: ${message}`);
  }
  project.provide("hasGpu", found);
}
