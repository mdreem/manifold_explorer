import { describe, expect, it } from "vitest";
import { type PerfSnapshot, perfReport } from "./perf-report";

const base: PerfSnapshot = {
  worlds: ["Wormhole"],
  benchmark: false,
  frames: {
    frames: 600,
    seconds: 5,
    fps: 120,
    meanMs: 8.333,
    p95Ms: 9.04,
    worstMs: 12.5,
    cpuMeanMs: 2.134,
    cpuP95Ms: 2.96,
  },
  gpuMs: 3.194,
  width: 4112,
  height: 2210,
  renderScale: 1,
  pixelRatio: 2,
  gpu: { vendor: "apple", architecture: "metal-3", device: "", description: "" },
  userAgent: "Test/1.0",
  link: "https://example.org/#case=wormhole",
  time: new Date(0),
};

describe("perfReport", () => {
  it("states the numbers and what they were measured on", () => {
    expect(perfReport(base)).toBe(
      [
        "Manifold Explorer performance",
        "World: Wormhole",
        "Frame rate: 120.0 fps over 5.0 s (600 frames)",
        "Frame time: 8.3 ms mean, 9.0 ms 95th percentile, 12.5 ms worst",
        "CPU time: 2.13 ms mean, 3.0 ms 95th percentile (this page's code per frame)",
        "GPU time: 3.19 ms (main pass, smoothed)",
        "Resolution: 4112×2210 (render scale 1, pixel ratio 2)",
        "GPU: apple metal-3",
        "Browser: Test/1.0",
        "View: https://example.org/#case=wormhole",
        "Time: 1970-01-01T00:00:00.000Z",
      ].join("\n"),
    );
  });

  it("never prints NaN or an empty GPU name", () => {
    const gpu = { vendor: "", architecture: "", device: "", description: "" };
    expect(perfReport({ ...base, gpuMs: undefined, gpu })).toMatch(
      /GPU time: not available in this browser[^]*GPU: not disclosed/,
    );
    expect(perfReport({ ...base, gpuMs: NaN })).toContain("GPU time: not measured yet");
  });

  it("says that a comparison times only the first world", () => {
    const r = perfReport({ ...base, worlds: ["Wormhole", "Black hole"], benchmark: true });
    expect(r).toContain("World: Wormhole | Black hole (benchmark view)");
    expect(r).toContain("smoothed, first world only");
  });
});
