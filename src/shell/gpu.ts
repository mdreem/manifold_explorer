import type { Gpu, RenderTarget } from "./case";
import { GpuTimer } from "./gpu-timer";

export class NoWebGpuError extends Error {}

/** Owns the device, the canvas context and the per-size render targets (MSAA colour, depth). */
export class GpuSurface implements Gpu {
  readonly sampleCount = 4;
  readonly depthFormat: GPUTextureFormat = "depth32float";
  private msaa?: GPUTexture;
  private depth?: GPUTexture;
  readonly timer: GpuTimer;
  private width = 0;
  private height = 0;

  private constructor(
    /** Kept alive on purpose: some browsers lose the device when the adapter is collected. */
    readonly adapter: GPUAdapter,
    readonly device: GPUDevice,
    readonly context: GPUCanvasContext,
    readonly format: GPUTextureFormat,
    private readonly canvas: HTMLCanvasElement,
  ) {
    this.timer = new GpuTimer(device);
  }

  static async create(canvas: HTMLCanvasElement): Promise<GpuSurface> {
    if (!navigator.gpu) throw new NoWebGpuError("This browser does not support WebGPU.");
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
    if (!adapter) throw new NoWebGpuError("No WebGPU adapter is available.");
    // Timestamp queries are optional: request them only where the adapter offers them.
    const requiredFeatures: GPUFeatureName[] = adapter.features.has("timestamp-query")
      ? ["timestamp-query"]
      : [];
    const device = await adapter.requestDevice({ requiredFeatures });
    const context = canvas.getContext("webgpu");
    if (!context) throw new NoWebGpuError("Could not create a WebGPU canvas context.");
    const format = navigator.gpu.getPreferredCanvasFormat();
    context.configure({ device, format, alphaMode: "opaque" });
    device.addEventListener("uncapturederror", (e) =>
      console.error("WebGPU:", (e as GPUUncapturedErrorEvent).error.message),
    );
    return new GpuSurface(adapter, device, context, format, canvas);
  }

  /** Resizes the canvas to its CSS size times `scale`; returns the size in pixels. */
  private fit(scale: number): [number, number] {
    const dpr = Math.min(window.devicePixelRatio || 1, 2) * scale;
    const max = this.device.limits.maxTextureDimension2D;
    const w = Math.max(1, Math.min(max, Math.round(this.canvas.clientWidth * dpr)));
    const h = Math.max(1, Math.min(max, Math.round(this.canvas.clientHeight * dpr)));
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
    return [w, h];
  }

  /**
   * The bare canvas texture at full resolution, for the compositor (split screen); the panes
   * then draw into their own offscreen targets.
   */
  acquireCanvas(): { view: GPUTextureView; width: number; height: number } {
    const [width, height] = this.fit(1);
    // `acquire` makes these again; at full size they are a few hundred megabytes.
    this.msaa?.destroy();
    this.depth?.destroy();
    this.msaa = this.depth = undefined;
    return { view: this.context.getCurrentTexture().createView(), width, height };
  }

  /** Resizes the canvas to its CSS size times `scale` and returns this frame's target. */
  acquire(scale: number): RenderTarget {
    const [w, h] = this.fit(scale);
    if (w !== this.width || h !== this.height || !this.msaa || !this.depth) {
      this.width = w;
      this.height = h;
      this.msaa?.destroy();
      this.depth?.destroy();
      const size = { width: w, height: h };
      this.msaa = this.device.createTexture({
        size,
        format: this.format,
        sampleCount: this.sampleCount,
        usage: GPUTextureUsage.RENDER_ATTACHMENT,
      });
      this.depth = this.device.createTexture({
        size,
        format: this.depthFormat,
        sampleCount: this.sampleCount,
        usage: GPUTextureUsage.RENDER_ATTACHMENT,
      });
    }
    return {
      colorView: this.msaa.createView(),
      resolveView: this.context.getCurrentTexture().createView(),
      depthView: this.depth.createView(),
      width: w,
      height: h,
      timestampWrites: this.timer.writes(),
    };
  }
}
