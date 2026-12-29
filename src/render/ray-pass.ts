import { blackbodyTable } from "../bh/blackbody";
import type { CaseContext, RenderTarget } from "../shell/case";

/** Four full floats: half ones are too coarse for a direction in a zoomed picture. */
const RAYS: GPUTextureFormat = "rgba32float";

/** What a pass has on the graphics card. */
interface Stage {
  readonly device: GPUDevice;
  /** Traces the rays, if that is a pass of its own. */
  readonly first?: GPURenderPipeline;
  readonly pipeline: GPURenderPipeline;
  readonly uniforms: GPUBuffer;
  readonly tables: readonly GPUBuffer[];
}

/**
 * A picture from one ray per pixel, traced in the fragment shader `fs` of a triangle `vs` that covers the
 * screen. The shader finds its uniforms at binding 0 and the colours of black bodies
 * (render/light.wgsl) at binding 1. Tables of the world's own come after that.
 *
 * With `twice` there is a pass before it: `trace_fs`, which only needs the uniforms, returns four numbers for each
 * pixel's ray. `fs` finds them in a texture at the last binding, so it can compare a pixel with its neighbours.
 */
export class RayPass {
  private stage?: Stage;
  /** What the first pass found, with its views' bindings, for one size of the picture. */
  private kept?: { rays: GPUTexture; first: GPUBindGroup; second: GPUBindGroup };
  private once?: GPUBindGroup;
  private readonly data: Float32Array<ArrayBuffer>;

  /** `floats`: the length of the uniforms. `own`: makes the world's own tables. */
  constructor(
    private readonly label: string,
    private readonly shader: string,
    floats: number,
    private readonly own: () => readonly Float32Array<ArrayBuffer>[] = () => [],
    private readonly twice = false,
  ) {
    this.data = new Float32Array(floats);
  }

  async init({ gpu }: CaseContext): Promise<void> {
    const { label } = this;
    const { device } = gpu;
    const module = device.createShaderModule({ label, code: this.shader });
    const pipelineOf = (entryPoint: string, format: GPUTextureFormat) =>
      device.createRenderPipelineAsync({
        label,
        layout: "auto",
        vertex: { module, entryPoint: "vs" },
        fragment: { module, entryPoint, targets: [{ format }] },
        primitive: { topology: "triangle-list" },
      });
    const [pipeline, first] = await Promise.all([
      pipelineOf("fs", gpu.format),
      this.twice ? pipelineOf("trace_fs", RAYS) : undefined,
    ]);
    // Only now: a pipeline that fails leaves nothing behind.
    const buffer = (size: number, usage: number) =>
      device.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST });
    const contents = [blackbodyTable(), ...this.own()];
    const uniforms = buffer(this.data.byteLength, GPUBufferUsage.UNIFORM);
    const tables = contents.map((table) => {
      const b = buffer(table.byteLength, GPUBufferUsage.STORAGE);
      device.queue.writeBuffer(b, 0, table);
      return b;
    });
    this.stage = { device, first, pipeline, uniforms, tables };
  }

  /** What `fs` reads, and for two passes the texture between them, made again when the size changes. */
  private bind(stage: Stage, width: number, height: number) {
    const { device, first, pipeline, uniforms, tables } = stage;
    const group = (p: GPURenderPipeline, resources: readonly GPUBindingResource[]) =>
      device.createBindGroup({
        layout: p.getBindGroupLayout(0),
        entries: resources.map((resource, binding) => ({ binding, resource })),
      });
    const buffers = [uniforms, ...tables].map((buffer) => ({ buffer }));
    if (!first) return { second: (this.once ??= group(pipeline, buffers)) };
    if (this.kept?.rays.width !== width || this.kept.rays.height !== height) {
      this.kept?.rays.destroy();
      const rays = device.createTexture({
        label: `${this.label} rays`,
        size: { width, height },
        format: RAYS,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      });
      this.kept = {
        rays,
        first: group(first, buffers.slice(0, 1)),
        second: group(pipeline, [...buffers, rays.createView()]),
      };
    }
    return this.kept;
  }

  /** Draws the picture. `write` fills in the uniforms. */
  render(
    encoder: GPUCommandEncoder,
    target: RenderTarget,
    write: (uniforms: Float32Array) => void,
  ): void {
    const { stage } = this;
    if (!stage) return;
    write(this.data);
    stage.device.queue.writeBuffer(stage.uniforms, 0, this.data);
    const bound = this.bind(stage, target.width, target.height);
    const draw = (
      pipeline: GPURenderPipeline,
      bindings: GPUBindGroup,
      view: GPUTextureView,
      timestampWrites?: GPURenderPassTimestampWrites,
    ) => {
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          { view, clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: "clear", storeOp: "store" },
        ],
        timestampWrites,
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bindings);
      pass.draw(3);
      pass.end();
    };
    let time = target.timestampWrites;
    if (stage.first && "rays" in bound) {
      // The time runs from the start of the first pass to the end of the second.
      const { querySet, beginningOfPassWriteIndex, endOfPassWriteIndex } = time ?? {};
      draw(
        stage.first,
        bound.first,
        bound.rays.createView(),
        querySet && { querySet, beginningOfPassWriteIndex },
      );
      time = querySet && { querySet, endOfPassWriteIndex };
    }
    // One ray per pixel: draw single-sampled, straight into the target.
    draw(stage.pipeline, bound.second, target.resolveView, time);
  }

  dispose(): void {
    this.stage?.uniforms.destroy();
    for (const b of this.stage?.tables ?? []) b.destroy();
    this.kept?.rays.destroy();
  }
}
