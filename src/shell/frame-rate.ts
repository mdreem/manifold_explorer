import { FpsOverlay } from "./fps";
import type { GpuSurface } from "./gpu";
import { perfReport } from "./perf-report";
import { prefs } from "./prefs";

/** What the numbers belong to, for a report of them. */
export interface Measured {
  /** Titles of the worlds on screen. */
  readonly worlds: readonly string[];
  /** Render scale of the first. */
  readonly renderScale: number;
  readonly benchmark: boolean;
  /** Link to exactly this view. */
  readonly link: string;
}

/** The frame-rate line: when it is shown, what it says, and the report that can be copied. */
export class FrameRate {
  private readonly overlay: FpsOverlay;
  /** The viewer wants it always, not only with the benchmark view. */
  private wanted: boolean;
  /** Size of the last frame's picture (the first pane's when comparing). */
  private drawn?: { readonly width: number; readonly height: number };

  constructor(
    private readonly root: HTMLElement,
    private readonly gpu: GpuSurface,
    dev: boolean,
    onCopy: () => void,
  ) {
    this.overlay = new FpsOverlay(root, onCopy);
    this.wanted = dev || prefs.showFps.get();
    root.hidden = !this.wanted;
    gpu.timer.onReading = (ms) => this.overlay.addGpu(ms);
  }

  get always(): boolean {
    return this.wanted;
  }

  /** The viewer's choice, which is remembered. */
  showAlways(on: boolean): void {
    this.wanted = on;
    this.root.hidden = !on;
    prefs.showFps.set(on);
  }

  /** The benchmark is about numbers: it shows them while it lasts. */
  showForBenchmark(on: boolean): void {
    this.root.hidden = !on && !this.wanted;
  }

  /** Starts measuring afresh: what is drawn has changed. */
  restart(): void {
    this.overlay.restart();
  }

  /** A frame that took `dt` seconds, `cpu` of them in this page's code. */
  tick(
    dt: number,
    cpu: number,
    { width, height }: { readonly width: number; readonly height: number },
    benchmark: boolean,
  ): void {
    this.drawn = { width, height };
    const { available, ms, share } = this.gpu.timer;
    const gpuText = available ? `GPU ${Number.isNaN(ms) ? "…" : ms.toFixed(2)} ms` : "GPU time n/a";
    this.overlay.tick(
      dt,
      cpu,
      share,
      `${gpuText} · ${width}×${height}${benchmark ? " · benchmark view" : ""}`,
    );
  }

  /** The numbers with what is needed to reproduce them; undefined before there are any. */
  report(of: Measured): string | undefined {
    const frames = this.overlay.summary();
    if (!frames || !this.drawn) return undefined;
    const { timer, adapter } = this.gpu;
    return perfReport({
      ...of,
      ...this.drawn,
      frames,
      gpuTimed: timer.available,
      pixelRatio: window.devicePixelRatio || 1,
      gpu: adapter.info,
      userAgent: navigator.userAgent,
      time: new Date(),
    });
  }
}
