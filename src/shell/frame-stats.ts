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
  /** GPU time of the pictures that were timed; undefined if none was. */
  readonly gpu?: { readonly meanMs: number; readonly p95Ms: number; readonly worstMs: number };
  /** Share of their width and height at which the pictures were drawn: the mean, and the least. */
  readonly shareMean: number;
  readonly shareLeast: number;
}

const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const ascending = (xs: readonly number[]) => [...xs].sort((a, b) => a - b);
/** 95% of them are at most this. */
const p95 = (sorted: readonly number[]) => sorted[Math.ceil(0.95 * sorted.length) - 1];

/** Durations of the most recent frames, up to `window` seconds of them. */
export class FrameStats {
  private times: number[] = [];
  /** Of the same frames. */
  private cpu: number[] = [];
  private shares: number[] = [];
  private total = 0;
  /** Seconds of all frames so far, and the GPU times (ms) with when they came. */
  private clock = 0;
  private gpu: { readonly at: number; readonly ms: number }[] = [];

  constructor(private readonly window = 5) {}

  /**
   * Adds a frame that took `dt` seconds, `cpu` of them in this page's code, and drops the frames
   * that left the window. `share`: see `FrameFeedback.drawnAt`.
   */
  add(dt: number, cpu: number, share = 1): void {
    this.times.push(dt);
    this.cpu.push(cpu);
    this.shares.push(share);
    this.total += dt;
    this.clock += dt;
    while (this.times.length > 1 && this.total - this.times[0] >= this.window) {
      this.total -= this.times.shift()!;
      this.cpu.shift();
      this.shares.shift();
    }
    this.gpu = this.gpu.filter(({ at }) => at > this.clock - this.total);
  }

  /** Adds the GPU time of a picture. It is known a few frames late, and not for every frame. */
  addGpu(ms: number): void {
    this.gpu.push({ at: this.clock, ms });
  }

  /** Forgets everything, so frames of different views are never averaged together. */
  clear(): void {
    this.times = [];
    this.cpu = [];
    this.shares = [];
    this.gpu = [];
    this.total = 0;
  }

  /** Undefined until there is a frame to report. */
  summary(): FrameSummary | undefined {
    const frames = this.times.length;
    if (frames === 0 || this.total <= 0) return undefined;
    const sorted = ascending(this.times);
    const gpu = ascending(this.gpu.map(({ ms }) => ms));
    return {
      frames,
      seconds: this.total,
      fps: frames / this.total,
      meanMs: (1000 * this.total) / frames,
      p95Ms: 1000 * p95(sorted),
      worstMs: 1000 * sorted[frames - 1],
      cpuMeanMs: 1000 * mean(this.cpu),
      cpuP95Ms: 1000 * p95(ascending(this.cpu)),
      gpu: gpu.length ? { meanMs: mean(gpu), p95Ms: p95(gpu), worstMs: gpu.at(-1)! } : undefined,
      shareMean: mean(this.shares),
      shareLeast: Math.min(...this.shares),
    };
  }
}
