import type { FrameSummary } from "./frame-stats";

/** Everything a performance report states; gathered by the shell, formatted here. */
export interface PerfSnapshot {
  /** Titles of the worlds on screen: one, or two when comparing. */
  readonly worlds: readonly string[];
  readonly benchmark: boolean;
  readonly frames: FrameSummary;
  /** Whether this browser can time the graphics card. */
  readonly gpuTimed: boolean;
  readonly width: number;
  readonly height: number;
  readonly renderScale: number;
  readonly pixelRatio: number;
  readonly gpu: Pick<GPUAdapterInfo, "vendor" | "architecture" | "device" | "description">;
  readonly userAgent: string;
  readonly link: string;
  readonly time: Date;
}

/** The performance numbers with what is needed to reproduce them, as plain text to paste. */
export function perfReport(s: PerfSnapshot): string {
  const f = s.frames;
  // While comparing, only the first world is timed and its picture's size reported.
  const first = s.worlds.length > 1 ? ", first world only" : "";
  const gpuTime =
    f.gpu !== undefined
      ? `${f.gpu.meanMs.toFixed(2)} ms mean, ${f.gpu.p95Ms.toFixed(2)} ms 95th percentile, ${f.gpu.worstMs.toFixed(2)} ms worst (main passes, same seconds${first})`
      : s.gpuTimed
        ? "not measured yet"
        : "not available in this browser";
  const percent = (share: number) => `${Math.round(100 * share)} %`;
  const { vendor, architecture, device, description } = s.gpu;
  const gpu = [vendor, architecture, device, description].filter(Boolean).join(" ");
  return [
    "Manifold Explorer performance",
    `World: ${s.worlds.join(" | ")}${s.benchmark ? " (benchmark view)" : ""}`,
    `Frame rate: ${f.fps.toFixed(1)} fps over ${f.seconds.toFixed(1)} s (${f.frames} frames)`,
    `Frame time: ${f.meanMs.toFixed(1)} ms mean, ${f.p95Ms.toFixed(1)} ms 95th percentile, ${f.worstMs.toFixed(1)} ms worst`,
    `CPU time: ${f.cpuMeanMs.toFixed(2)} ms mean, ${f.cpuP95Ms.toFixed(1)} ms 95th percentile (this page's code per frame)`,
    `GPU time: ${gpuTime}`,
    `Resolution: ${s.width}×${s.height} (render scale ${s.renderScale}, pixel ratio ${s.pixelRatio}${first})`,
    // Only worlds that draw coarser while you move say anything here.
    ...(f.shareLeast < 1
      ? [
          `Rays in hard places: ${percent(f.shareMean)} of one per pixel on average, ${percent(f.shareLeast)} at least`,
        ]
      : []),
    `GPU: ${gpu || "not disclosed by the browser"}`,
    `Browser: ${s.userAgent}`,
    `View: ${s.link}`,
    `Time: ${s.time.toISOString()}`,
  ].join("\n");
}
