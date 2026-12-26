/** What the recent frames say about performance; times in milliseconds. */
export interface FrameSummary {
  readonly frames: number;
  readonly seconds: number;
  readonly fps: number;
  readonly meanMs: number;
  /** 95% of the frames were at least this fast. */
  readonly p95Ms: number;
  readonly worstMs: number;
  /** Time that this page's own code took per frame. The rest is waiting for the GPU or the screen. */
  readonly cpuMeanMs: number;
  readonly cpuP95Ms: number;
}

/** Durations of the most recent frames, up to `window` seconds of them. */
export class FrameStats {
  private times: number[] = [];
  /** Of the same frames. */
  private cpu: number[] = [];
  private total = 0;

  constructor(private readonly window = 5) {}

  /**
   * Adds a frame that took `dt` seconds, `cpu` of them in this page's code, and drops the frames
   * that left the window.
   */
  add(dt: number, cpu: number): void {
    this.times.push(dt);
    this.cpu.push(cpu);
    this.total += dt;
    while (this.times.length > 1 && this.total - this.times[0] >= this.window) {
      this.total -= this.times.shift()!;
      this.cpu.shift();
    }
  }

  /** Forgets everything, so frames of different views are never averaged together. */
  clear(): void {
    this.times = [];
    this.cpu = [];
    this.total = 0;
  }

  /** Undefined until there is a frame to report. */
  summary(): FrameSummary | undefined {
    const frames = this.times.length;
    if (frames === 0 || this.total <= 0) return undefined;
    const ascending = (xs: number[]): number[] => [...xs].sort((a, b) => a - b);
    const sorted = ascending(this.times);
    const p95 = Math.ceil(0.95 * frames) - 1;
    return {
      frames,
      seconds: this.total,
      fps: frames / this.total,
      meanMs: (1000 * this.total) / frames,
      p95Ms: 1000 * sorted[p95],
      worstMs: 1000 * sorted[frames - 1],
      cpuMeanMs: (1000 * this.cpu.reduce((a, b) => a + b, 0)) / frames,
      cpuP95Ms: 1000 * ascending(this.cpu)[p95],
    };
  }
}
