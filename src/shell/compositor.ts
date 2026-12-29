import type { Gpu, RenderTarget } from "./case";
import type { Rect } from "./split";

/**
 * A render target a case draws into instead of the canvas: multisampled colour and depth, and a
 * single-sampled resolve texture the compositor can sample. It keeps its textures while the
 * size stays the same.
 */
export class OffscreenTarget {
  private msaa?: GPUTexture;
  private depth?: GPUTexture;
  private resolve?: GPUTexture;
  private width = 0;
  private height = 0;

  constructor(private readonly gpu: Gpu) {}

  /** This frame's target at w×h pixels, timed if the GPU timer's part is given. */
  target(
    w: number,
    h: number,
    timing?: Pick<RenderTarget, "timestampWrites" | "feedback">,
  ): RenderTarget {
    const most = this.gpu.device.limits.maxTextureDimension2D;
    w = Math.min(most, Math.max(1, Math.round(w)));
    h = Math.min(most, Math.max(1, Math.round(h)));
    if (w !== this.width || h !== this.height || !this.resolve) {
      this.dispose();
      this.width = w;
      this.height = h;
      const { device, format, sampleCount, depthFormat } = this.gpu;
      const size = { width: w, height: h };
      const usage = GPUTextureUsage.RENDER_ATTACHMENT;
      this.msaa = device.createTexture({ size, format, sampleCount, usage });
      this.depth = device.createTexture({ size, format: depthFormat, sampleCount, usage });
      this.resolve = device.createTexture({
        size,
        format,
        usage: usage | GPUTextureUsage.TEXTURE_BINDING,
      });
    }
    return {
      colorView: this.msaa!.createView(),
      resolveView: this.resolve.createView(),
      depthView: this.depth!.createView(),
      width: w,
      height: h,
      ...timing,
    };
  }

  /** The finished picture, for the compositor. */
  get texture(): GPUTexture | undefined {
    return this.resolve;
  }

  dispose(): void {
    this.msaa?.destroy();
    this.depth?.destroy();
    this.resolve?.destroy();
    this.msaa = this.depth = this.resolve = undefined;
  }
}

const SHADER = /* wgsl */ `
@group(0) @binding(0) var pic: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;

struct Out { @builtin(position) pos: vec4f, @location(0) uv: vec2f };

@vertex fn vs(@builtin(vertex_index) i: u32) -> Out {
  // One triangle that covers the viewport.
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
  var o: Out;
  o.pos = vec4f(p, 0.0, 1.0);
  o.uv = vec2f(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
  return o;
}

@fragment fn fs(o: Out) -> @location(0) vec4f {
  return textureSample(pic, smp, o.uv);
}
`;

/** One pane of the composed picture: a finished texture and where it goes on the canvas. */
export interface ComposedPane {
  readonly texture: GPUTexture;
  readonly rect: Rect;
}

/**
 * Puts finished pictures side by side on the canvas: one textured triangle per pane, clipped
 * to the pane's viewport. The cases never learn that they share the screen.
 */
export class Compositor {
  private readonly pipeline: GPURenderPipeline;
  private readonly sampler: GPUSampler;

  constructor(private readonly gpu: Gpu) {
    const module = gpu.device.createShaderModule({ code: SHADER });
    this.pipeline = gpu.device.createRenderPipeline({
      layout: "auto",
      vertex: { module, entryPoint: "vs" },
      fragment: { module, entryPoint: "fs", targets: [{ format: gpu.format }] },
      primitive: { topology: "triangle-list" },
    });
    this.sampler = gpu.device.createSampler({ magFilter: "linear", minFilter: "linear" });
  }

  draw(encoder: GPUCommandEncoder, canvas: GPUTextureView, panes: readonly ComposedPane[]): void {
    const pass = encoder.beginRenderPass({
      label: "compose panes",
      colorAttachments: [
        {
          view: canvas,
          // The seams between panes.
          clearValue: { r: 0.02, g: 0.02, b: 0.03, a: 1 },
          loadOp: "clear",
          storeOp: "store",
        },
      ],
    });
    pass.setPipeline(this.pipeline);
    for (const p of panes) {
      const [x, y, w, h] = p.rect;
      if (w < 1 || h < 1) continue;
      pass.setBindGroup(
        0,
        this.gpu.device.createBindGroup({
          layout: this.pipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: p.texture.createView() },
            { binding: 1, resource: this.sampler },
          ],
        }),
      );
      pass.setViewport(x, y, w, h, 0, 1);
      pass.setScissorRect(x, y, w, h);
      pass.draw(3);
    }
    pass.end();
  }
}
