/** What the recent frames say about performance; times in milliseconds. */
export interface FrameSummary {
  readonly frames: number;
  readonly seconds: number;
  readonly fps: number;
  readonly meanMs: number;
  /** 95% of the frames were at least this fast. */
  readonly p95Ms: number;
  readonly worstMs: number;
}

/** Durations of the most recent frames, up to `window` seconds of them. */
export class FrameStats {
  private times: number[] = [];
  private total = 0;

  constructor(private readonly window = 5) {}

  /** Adds a frame that took `dt` seconds and drops the frames that left the window. */
  add(dt: number): void {
    this.times.push(dt);
    this.total += dt;
    while (this.times.length > 1 && this.total - this.times[0] >= this.window) {
      this.total -= this.times.shift()!;
    }
  }

  /** Forgets everything, so frames of different views are never averaged together. */
  clear(): void {
    this.times = [];
    this.total = 0;
  }

  /** Undefined until there is a frame to report. */
  summary(): FrameSummary | undefined {
    const frames = this.times.length;
    if (frames === 0 || this.total <= 0) return undefined;
    const sorted = [...this.times].sort((a, b) => a - b);
    return {
      frames,
      seconds: this.total,
      fps: frames / this.total,
      meanMs: (1000 * this.total) / frames,
      p95Ms: 1000 * sorted[Math.ceil(0.95 * frames) - 1],
      worstMs: 1000 * sorted[frames - 1],
    };
  }
}
