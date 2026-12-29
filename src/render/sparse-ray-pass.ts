import { blackbodyTable } from "../bh/blackbody";
import type { CaseContext, RenderTarget } from "../shell/case";
import { type Goal, Pace, RAY_SHARES } from "./pace";

/** Four full floats: half ones are too coarse for a direction in a zoomed picture. */
const RAYS: GPUTextureFormat = "rgba32float";
/** The binding of the rays of `some_fs`. */
const SOME = 20;
/** The levels with such rays. The last one, see `Pace`, makes do with the sparse ones. */
const WITH_SOME: readonly number[] = [1, 2];
/** Every so many pixels, across and down, has a ray of the first pass. As `SPARSE` in the shader. */
export const SPARSE = 4;
/** At most this share of the pixels gets more than one ray. */
const MOST_EDGES = 1 / 4;
/** A view that stayed the same for so many frames holds still. A hand on the mouse pauses for one or two. */
const STILL_FRAMES = 12;
/** The same for the edges of a view that is too slow to move in full: they would hold up the next motion. */
const SLOW_STILL_FRAMES = 40;

/** When pixels at edges get more rays: never, once the view holds still, or in every picture. */
export type Edges = "never" | "still" | "always";

/** Writes the uniforms, for a picture with fewer rays if `level` is above 0, see `Pace`. */
export type Write = (uniforms: Float32Array, level: number) => void;

export interface How {
  readonly edges: Edges;
  /** Follow fewer rays while the view changes if it takes too long. Without it, always all of them. */
  readonly moving?: Goal;
  /** Follow new rays in every picture, as if the view changed all the time. For measuring. */
  readonly anew?: boolean;
}

type Step = "sparse" | "some" | "fill" | "list" | "edges" | "plain" | "smooth";

/** Textures and the like that a world adds. */
export interface Own {
  /** Their bindings, from 10 to 19, for the shader code that follows rays and for the code that gives them colours. */
  readonly tracing: readonly number[];
  readonly colouring: readonly number[];
  /** What is bound there. Asked for when the bindings are made: at the start, for a new size, after `renew`. */
  bound(): Readonly<Record<number, GPUBindingResource>>;
}

/** What stays the same on the graphics card. */
interface Stage {
  readonly device: GPUDevice;
  readonly sparse: GPURenderPipeline;
  readonly some: GPURenderPipeline;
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
  /** To be freed with it. */
  readonly owned: (GPUTexture | GPUBuffer)[];
  readonly sparse: GPUTextureView;
  readonly rays: GPUTextureView;
  readonly bound: Readonly<Record<Step, GPUBindGroup>>;
  /** By level: where the rays of `some_fs` go, and the bindings of `fill_fs` with them. Made when first needed. */
  readonly some: Map<number, { readonly view: GPUTextureView; readonly fill: GPUBindGroup }>;
  readonly withSome: (view: GPUTextureView) => GPUBindGroup;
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
 * While the view changes, step 2 may be cheaper: `some_fs` follows the rays of only some pixels, and the others borrow
 * theirs. Once the view holds still, each pixel gets its own.
 *
 * The bindings are those of src/render/wgsl/sparse/passes.wgsl, and the world's own from 10 to 19.
 */
export class SparseRayPass {
  private stage?: Stage;
  private sized?: Sized;
  private readonly pace = new Pace();
  /** The level that the rays on the graphics card belong to; undefined without any. */
  private shown?: number;
  private readonly data: Float32Array<ArrayBuffer>;
  /** The uniforms of the view they belong to, as for all rays, and how many frames ago they were new. */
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
    const [sparse, some, fill, list, edges, plain, smooth] = await Promise.all([
      draws("sparse_fs", RAYS),
      draws("some_fs", RAYS),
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
      ...{ device, sparse, some, fill, list, edges, plain, smooth, blackbody },
      uniforms: buffer(this.data.byteLength, GPUBufferUsage.UNIFORM),
      count: buffer(16, GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT),
    };
  }

  /** Makes everything anew for the next picture, after what the world binds has changed. */
  renew(): void {
    this.sized?.owned.forEach((o) => o.destroy());
    this.sized = undefined;
    this.shown = undefined;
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
    const withSome = (view: GPUTextureView) => {
      resources[SOME] = view;
      return group(stage.fill, [0, 2, SOME, ...tracing]);
    };
    return (this.sized = {
      ...{ width, height, sparse: sparseView, rays: raysView, withSome },
      owned: [sparse, rays, fine, list],
      some: new Map(),
      bound: {
        sparse: group(stage.sparse, [0, ...tracing]),
        some: group(stage.some, [0, 2, ...tracing]),
        // Not read without fewer rays, but something has to be there.
        fill: withSome(sparseView),
        list: group(stage.list, [3, 4, 5, 6]),
        edges: group(stage.edges, [0, 1, 3, 6, 7, 8, ...tracing, ...colouring]),
        plain: group(stage.plain, [0, 1, 3, 9, ...colouring]),
        smooth: group(stage.smooth, [0, 1, 3, 9, ...colouring]),
      },
    });
  }

  /** The texture for the rays of some pixels, without gaps, and the bindings with it. */
  private someOf({ device }: Stage, sized: Sized, level: number) {
    const made = sized.some.get(level);
    if (made) return made;
    const texture = device.createTexture({
      label: `${this.label} some`,
      size: {
        width: Math.ceil(sized.width / 2),
        height: level === 1 ? sized.height : Math.ceil(sized.height / 2),
      },
      format: RAYS,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
    sized.owned.push(texture);
    const view = texture.createView();
    const some = { view, fill: sized.withSome(view) };
    sized.some.set(level, some);
    return some;
  }

  /** Draws the picture. `write` fills in the uniforms. */
  render(
    encoder: GPUCommandEncoder,
    target: RenderTarget,
    { edges, moving, anew = false }: How,
    write: Write,
  ): void {
    const { stage, pace } = this;
    if (!stage) return;
    const { width, height, timestampWrites, feedback } = target;
    const { queue } = stage.device;
    const sized = this.fit(stage, width, height);
    const { bound } = sized;
    write(this.data, 0);
    const first = this.shown === undefined;
    const changed = first || anew || this.data.some((x, i) => x !== this.drawn[i]);
    this.age = changed ? 0 : this.age + 1;
    if (changed) this.drawn.set(this.data);
    // The first picture is in full: it is there to stay for a moment, and tells how long that takes.
    let level = this.shown ?? 0;
    if (!moving || first || this.age >= STILL_FRAMES) level = 0;
    else if (changed) level = pace.level(moving);
    const isNew = changed || level !== this.shown;
    this.shown = level;
    feedback?.drawnAt(RAY_SHARES[level]);

    const steps: ((time?: GPURenderPassTimestampWrites) => void)[] = [];
    const draw = (
      step: Exclude<Step, "list" | "edges">,
      view: GPUTextureView,
      bindings: GPUBindGroup,
    ) =>
      steps.push((timestampWrites) => {
        const pass = encoder.beginRenderPass({
          colorAttachments: [
            { view, clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: "clear", storeOp: "store" },
          ],
          timestampWrites,
        });
        pass.setPipeline(stage[step]);
        pass.setBindGroup(0, bindings);
        pass.draw(3);
        pass.end();
      });

    if (isNew) {
      this.hasEdges = false;
      if (level > 0) write(this.data, level);
      queue.writeBuffer(stage.uniforms, 0, this.data);
      draw("sparse", sized.sparse, bound.sparse);
      const some = WITH_SOME.includes(level) ? this.someOf(stage, sized, level) : undefined;
      if (some) draw("some", some.view, bound.some);
      draw("fill", sized.rays, some?.fill ?? bound.fill);
      if (moving) feedback?.gpuTime?.((ms) => pace.took(ms, level, moving));
    }
    const wait = moving && pace.level(moving) > 0 ? SLOW_STILL_FRAMES : STILL_FRAMES;
    const smooth = edges === "always" || (edges === "still" && !isNew && this.age >= wait);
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
    const colours = smooth ? "smooth" : "plain";
    draw(colours, target.resolveView, bound[colours]);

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
