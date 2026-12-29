import type { RenderTarget } from "./case";

/**
 * GPU time of the frame's main render pass (of all of them, in a world with several), measured with timestamp queries. Where the
 * `timestamp-query` feature is missing, `writes()` returns undefined and `ms` stays NaN,
 * so cases and the overlay work unchanged.
 */
export class GpuTimer {
  private readonly querySet?: GPUQuerySet;
  private readonly resolveBuffer?: GPUBuffer;
  private readonly readBuffers: GPUBuffer[] = [];
  private readonly free: GPUBuffer[] = [];
  private pending?: GPUBuffer;
  /** Smoothed GPU time per frame in milliseconds, NaN when unavailable. */
  ms = NaN;
  /** Share of its width and height at which this frame's picture was drawn. */
  share = 1;
  /** Gets every reading (ms). */
  onReading?: (ms: number) => void;
  private listeners: ((ms: number) => void)[] = [];

  constructor(device: GPUDevice) {
    if (!device.features.has("timestamp-query")) return;
    this.querySet = device.createQuerySet({ type: "timestamp", count: 2 });
    this.resolveBuffer = device.createBuffer({
      size: 16,
      usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC,
    });
    for (let i = 0; i < 3; i++) {
      const b = device.createBuffer({
        size: 16,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
      });
      this.readBuffers.push(b);
      this.free.push(b);
    }
  }

  get available(): boolean {
    return this.querySet !== undefined;
  }

  /** What a frame's target needs to be timed. */
  start(): Pick<RenderTarget, "timestampWrites" | "feedback"> {
    this.share = 1;
    const listeners: ((ms: number) => void)[] = (this.listeners = []);
    const timestampWrites = this.writes();
    return {
      timestampWrites,
      feedback: {
        gpuTime: timestampWrites && ((then) => void listeners.push(then)),
        drawnAt: (share) => (this.share = share),
      },
    };
  }

  /** Timestamp writes for one render pass; undefined if unsupported or all buffers are busy. */
  private writes(): GPURenderPassTimestampWrites | undefined {
    // A frame that failed between here and `collect` never gave its buffer back.
    if (this.pending) this.free.push(this.pending);
    this.pending = undefined;
    if (!this.querySet || this.free.length === 0) return undefined;
    this.pending = this.free.pop();
    return { querySet: this.querySet, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 };
  }

  /** Call after the case has recorded its passes, before `finish()`. */
  resolve(encoder: GPUCommandEncoder): void {
    if (!this.querySet || !this.resolveBuffer || !this.pending) return;
    encoder.resolveQuerySet(this.querySet, 0, 2, this.resolveBuffer, 0);
    encoder.copyBufferToBuffer(this.resolveBuffer, 0, this.pending, 0, 16);
  }

  /** Call after `queue.submit`. Reads the result asynchronously, without stalling the frame. */
  collect(): void {
    const buffer = this.pending;
    if (!buffer) return;
    this.pending = undefined;
    const { listeners } = this;
    buffer
      .mapAsync(GPUMapMode.READ)
      .then(() => {
        const t = new BigUint64Array(buffer.getMappedRange());
        const ms = Number(t[1] - t[0]) / 1e6;
        // Some drivers jump now and then.
        if (!(ms >= 0 && ms < 1000)) return;
        this.ms = Number.isNaN(this.ms) ? ms : this.ms * 0.9 + ms * 0.1;
        this.onReading?.(ms);
        for (const then of listeners) then(ms);
      })
      // A failed reading is no reason to stop measuring.
      .catch(() => {})
      .finally(() => {
        buffer.unmap();
        this.free.push(buffer);
      });
  }
}
