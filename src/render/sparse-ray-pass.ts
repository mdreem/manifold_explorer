import { blackbodyTable } from "../bh/blackbody";
import type { CaseContext, RenderTarget } from "../shell/case";

/** Four full floats: half ones are too coarse for a direction in a zoomed picture. */
const RAYS: GPUTextureFormat = "rgba32float";
/** Every so many pixels, across and down, has a ray of the first pass. As `SPARSE` in the shader. */
export const SPARSE = 4;
/** At most this share of the pixels gets more than one ray. */
const MOST_EDGES = 1 / 4;
/** A view that stayed the same for so many frames holds still. A hand on the mouse pauses for one or two. */
const STILL_FRAMES = 12;

/** When pixels at edges get more rays: never, once the view holds still, or in every picture. */
export type Edges = "never" | "still" | "always";

type Step = "sparse" | "fill" | "list" | "edges" | "plain" | "smooth";

/** Textures and the like that a world adds. */
export interface Own {
  /** Their bindings, from 10 on, for the shader code that follows rays and for the code that gives them colours. */
  readonly tracing: readonly number[];
  readonly colouring: readonly number[];
  /** What is bound there. Asked for when the bindings are made: at the start, for a new size, after `renew`. */
  bound(): Readonly<Record<number, GPUBindingResource>>;
}

/** What stays the same on the graphics card. */
interface Stage {
  readonly device: GPUDevice;
  readonly sparse: GPURenderPipeline;
  readonly fill: GPURenderPipeline;
  readonly list: GPUComputePipeline;
  readonly edges: GPUComputePipeline;
  /** Colours the picture: with one ray per pixel, or with the colours at edges. */
  readonly plain: GPURenderPipeline;
  readonly smooth: GPURenderPipeline;
  readonly uniforms: GPUBuffer;
  readonly blackbody: GPUBuffer;
  /** How many groups of edge pixels there are, for the indirect dispatch, and how many pixels. */
  readonly count: GPUBuffer;
}

/** What depends on the size of the picture. */
interface Sized {
  readonly width: number;
  readonly height: number;
  readonly owned: readonly (GPUTexture | GPUBuffer)[];
  readonly sparse: GPUTextureView;
  readonly rays: GPUTextureView;
  readonly bound: Readonly<Record<Step, GPUBindGroup>>;
}

/**
 * A picture from fewer rays than pixels where it is even, and more at its edges. The steps, by their entry point:
 *
 * 1. `sparse_fs` follows a ray for every fourth pixel across and down.
 * 2. `fill_fs` finds the ray of every pixel: from the sparse ones round it, or by following it.
 * 3. `list_cs` makes a list of the pixels at edges.
 * 4. `edges_cs` follows more rays for those. The list keeps the graphics card's threads busy: they work in
 *    groups, and a group takes as long as its slowest thread, so edges spread over a picture leave most of them waiting.
 * 5. `fs` colours the picture. With `SMOOTH` it takes the colours of step 4 where there are some.
 *
 * What stays the same is not computed again: while the view holds still, only the last step runs.
 *
 * The bindings are those of src/render/wgsl/sparse/passes.wgsl, and the world's own from 10 on.
 */
export class SparseRayPass {
  private stage?: Stage;
  private sized?: Sized;
  private readonly data: Float32Array<ArrayBuffer>;
  /** The uniforms of the rays on the graphics card, and how many frames ago they were new. */
  private readonly drawn: Float32Array<ArrayBuffer>;
  private age = 0;
  /** Whether the edges belong to those rays. */
  private hasEdges = false;

  /** `floats`: the length of the uniforms. */
  constructor(
    private readonly label: string,
    private readonly shader: string,
    floats: number,
    private readonly own?: Own,
  ) {
    this.data = new Float32Array(floats);
    this.drawn = new Float32Array(floats);
  }

  async init({ gpu }: CaseContext): Promise<void> {
    const { label } = this;
    const { device } = gpu;
    const module = device.createShaderModule({ label, code: this.shader });
    const draws = (
      entryPoint: string,
      format: GPUTextureFormat,
      constants?: Record<string, number>,
    ) =>
      device.createRenderPipelineAsync({
        label: `${label} ${entryPoint}`,
        layout: "auto",
        vertex: { module, entryPoint: "vs" },
        fragment: { module, entryPoint, constants, targets: [{ format }] },
        primitive: { topology: "triangle-list" },
      });
    const computes = (entryPoint: string) =>
      device.createComputePipelineAsync({
        label: `${label} ${entryPoint}`,
        layout: "auto",
        compute: { module, entryPoint },
      });
    const [sparse, fill, list, edges, plain, smooth] = await Promise.all([
      draws("sparse_fs", RAYS),
      draws("fill_fs", RAYS),
      computes("list_cs"),
      computes("edges_cs"),
      draws("fs", gpu.format, { SMOOTH: 0 }),
      draws("fs", gpu.format, { SMOOTH: 1 }),
    ]);
    // Only now: a pipeline that fails leaves nothing behind.
    const buffer = (size: number, usage: number) =>
      device.createBuffer({ label, size, usage: usage | GPUBufferUsage.COPY_DST });
    const table = blackbodyTable();
    const blackbody = buffer(table.byteLength, GPUBufferUsage.STORAGE);
    device.queue.writeBuffer(blackbody, 0, table);
    this.stage = {
      ...{ device, sparse, fill, list, edges, plain, smooth, blackbody },
      uniforms: buffer(this.data.byteLength, GPUBufferUsage.UNIFORM),
      count: buffer(16, GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT),
    };
  }

  /** Makes everything anew for the next picture, after what the world binds has changed. */
  renew(): void {
    this.sized?.owned.forEach((o) => o.destroy());
    this.sized = undefined;
  }

  /** Textures and bindings for a picture of this size, made again when it changes. */
  private fit(stage: Stage, width: number, height: number): Sized {
    if (this.sized?.width === width && this.sized.height === height) return this.sized;
    this.renew();
    const { device, uniforms, blackbody, count } = stage;
    const texture = (w: number, h: number, format: GPUTextureFormat, usage: number) =>
      device.createTexture({
        label: this.label,
        size: { width: w, height: h },
        format,
        usage: usage | GPUTextureUsage.TEXTURE_BINDING,
      });
    // One more on the near side and two on the far one, so that every pixel has two on each side.
    const [across, down] = [width, height].map((n) => Math.floor((n - 1) / SPARSE) + 4);
    const sparse = texture(across, down, RAYS, GPUTextureUsage.RENDER_ATTACHMENT);
    const rays = texture(width, height, RAYS, GPUTextureUsage.RENDER_ATTACHMENT);
    const fine = texture(width, height, "rgba16float", GPUTextureUsage.STORAGE_BINDING);
    const list = device.createBuffer({
      label: this.label,
      size: 4 * Math.max(Math.ceil(width * height * MOST_EDGES), 1),
      usage: GPUBufferUsage.STORAGE,
    });
    const [sparseView, raysView, fineView] = [sparse, rays, fine].map((t) => t.createView());
    const resources: Record<number, GPUBindingResource> = {
      0: { buffer: uniforms },
      1: { buffer: blackbody },
      2: sparseView,
      3: raysView,
      4: { buffer: list },
      5: { buffer: count },
      6: fineView,
      7: { buffer: list },
      8: { buffer: count },
      9: fineView,
      ...this.own?.bound(),
    };
    const { tracing = [], colouring = [] } = this.own ?? {};
    const group = (p: GPURenderPipeline | GPUComputePipeline, bindings: readonly number[]) =>
      device.createBindGroup({
        layout: p.getBindGroupLayout(0),
        entries: bindings.map((binding) => ({ binding, resource: resources[binding] })),
      });
    return (this.sized = {
      ...{ width, height, owned: [sparse, rays, fine, list], sparse: sparseView, rays: raysView },
      bound: {
        sparse: group(stage.sparse, [0, ...tracing]),
        fill: group(stage.fill, [0, 2, ...tracing]),
        list: group(stage.list, [3, 4, 5, 6]),
        edges: group(stage.edges, [0, 1, 3, 6, 7, 8, ...tracing, ...colouring]),
        plain: group(stage.plain, [0, 1, 3, 9, ...colouring]),
        smooth: group(stage.smooth, [0, 1, 3, 9, ...colouring]),
      },
    });
  }

  /** Draws the picture. `write` fills in the uniforms. */
  render(
    encoder: GPUCommandEncoder,
    target: RenderTarget,
    edges: Edges,
    write: (uniforms: Float32Array) => void,
  ): void {
    const { stage } = this;
    if (!stage) return;
    const { width, height, timestampWrites } = target;
    const { queue } = stage.device;
    const before = this.sized;
    const sized = this.fit(stage, width, height);
    const { bound } = sized;
    write(this.data);
    const isNew = sized !== before || this.data.some((x, i) => x !== this.drawn[i]);
    this.age = isNew ? 0 : this.age + 1;

    const steps: ((time?: GPURenderPassTimestampWrites) => void)[] = [];
    const draw = (step: "sparse" | "fill" | "plain" | "smooth", view: GPUTextureView) =>
      steps.push((timestampWrites) => {
        const pass = encoder.beginRenderPass({
          colorAttachments: [
            { view, clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: "clear", storeOp: "store" },
          ],
          timestampWrites,
        });
        pass.setPipeline(stage[step]);
        pass.setBindGroup(0, bound[step]);
        pass.draw(3);
        pass.end();
      });

    if (isNew) {
      this.drawn.set(this.data);
      this.hasEdges = false;
      queue.writeBuffer(stage.uniforms, 0, this.data);
      draw("sparse", sized.sparse);
      draw("fill", sized.rays);
    }
    const smooth = edges === "always" || (edges === "still" && this.age >= STILL_FRAMES);
    if (smooth && !this.hasEdges) {
      this.hasEdges = true;
      queue.writeBuffer(stage.count, 0, new Uint32Array([0, 1, 1, 0]));
      steps.push((timestampWrites) => {
        const pass = encoder.beginComputePass({ timestampWrites });
        pass.setPipeline(stage.list);
        pass.setBindGroup(0, bound.list);
        pass.dispatchWorkgroups(Math.ceil(width / 8), Math.ceil(height / 8));
        pass.setPipeline(stage.edges);
        pass.setBindGroup(0, bound.edges);
        pass.dispatchWorkgroupsIndirect(stage.count, 0);
        pass.end();
      });
    }
    // One colour per pixel: draw single-sampled, straight into the target.
    draw(smooth ? "smooth" : "plain", target.resolveView);

    // The time runs from the start of the first step to the end of the last.
    const { querySet, beginningOfPassWriteIndex, endOfPassWriteIndex } = timestampWrites ?? {};
    steps.forEach((step, i) => {
      const first = i === 0;
      const last = i === steps.length - 1;
      step(
        querySet && (first || last)
          ? {
              querySet,
              ...(first && { beginningOfPassWriteIndex }),
              ...(last && { endOfPassWriteIndex }),
            }
          : undefined,
      );
    });
  }

  dispose(): void {
    this.renew();
    for (const b of [this.stage?.uniforms, this.stage?.blackbody, this.stage?.count]) b?.destroy();
  }
}
