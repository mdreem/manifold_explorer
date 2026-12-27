import type { Mat4 } from "../../math/mat4";
import { type LightBoost, dopplerOf } from "../../math/boost";
import type { Gpu } from "../../shell/case";
import type { CurvedRenderer, PassDrawer } from "./renderer";
import type { ShadowPart } from "./sun-shadows";
import { skinnedCasterShader, skinnedShader } from "./shaders";

/** Bytes per vertex: position f32×3, normal snorm8×4, uv unorm16×2, joints u8×4, weights unorm8×4. */
export const SKINNED_VERTEX_BYTES = 28;
/** Floats per bone and frame: three rows of an affine matrix. */
export const FLOATS_PER_BONE = 12;
/** Model matrix (16), clip pose (3), brightness (1), velocity (3) and pace (1). */
const FLOATS_PER_FIGURE = 24;
const AT_REST = [0, 0, 0] as const;
/** Fewer mip levels than the atlas allows, so its parts do not bleed into each other. */
const MIP_LEVELS = 6;

export interface LevelOfDetail {
  readonly vertices: number;
  readonly indices: number;
}

/** A figure with a baked, looping walk and perhaps a standing clip (see scripts/people/build_people.py). */
export interface SkinnedData {
  /** Levels of detail, the full figure first; they follow each other in the buffers. */
  readonly lods: readonly LevelOfDetail[];
  readonly vertices: Uint8Array<ArrayBuffer>;
  readonly indices: Uint16Array<ArrayBuffer>;
  readonly bones: number;
  readonly walkFrames: number;
  /** 0 if the figure has no standing clip. */
  readonly idleFrames: number;
  /** (walkFrames + idleFrames) × bones × FLOATS_PER_BONE. */
  readonly palette: Float32Array<ArrayBuffer>;
  readonly atlas: ImageBitmap;
}

/** How a figure moves: times in frames (≥ 0) into its clips, blended by `walk`. */
export interface ClipPose {
  readonly walkTime: number;
  readonly idleTime: number;
  /** 0 standing … 1 walking. */
  readonly walk: number;
}

/** A figure's pose and where it stands (its feet). */
export interface Figure extends ClipPose {
  readonly frame: Mat4;
  /** Dims far copies in closed spaces; 1 by default. */
  readonly brightness?: number;
  /** As for a `Thing` (textured.ts). */
  readonly velocity?: readonly [number, number, number];
  /** With a velocity: frames of the walk per metre of light travel, on the figure's own clock. */
  readonly pace?: number;
}

/** What decides how much detail a figure needs, and whether it can be seen at all. */
export interface Viewpoint {
  /** World to camera, as for the renderer. */
  readonly view: Mat4;
  /** Metres per model unit. */
  readonly unit: number;
  readonly curvature: 1 | 0 | -1;
  /** The motion of an observer flying past the camera, in camera coordinates. */
  readonly boost?: LightBoost;
}

/**
 * From this many metres on, the next level of detail. The metres are those at which a figure
 * would look as small in flat space, so that a person near the antipode, who looks large, is
 * drawn in full.
 */
export const LOD_METRES = [10, 30, 110] as const;

/**
 * How far away something `size` metres large that stands at `frame` would look as small in flat
 * space (m), or undefined if it is behind the camera.
 */
export function apparentDistance(frame: Mat4, v: Viewpoint, size: number): number | undefined {
  const m = v.view;
  const at = (r: number): number =>
    m[r] * frame[12] + m[r + 4] * frame[13] + m[r + 8] * frame[14] + m[r + 12] * frame[15];
  const [x, y, z] = [at(0), at(1), at(2)];
  // |xyz| is sin d, d or sinh d: in every space, apparent size goes as 1 over it.
  const metres = Math.hypot(x, y, z) * v.unit;
  // To a moving observer things ahead look smaller by the Doppler factor and things behind larger,
  // and some that are behind the camera come into view.
  if (v.boost) return metres * dopplerOf(v.boost, [x, y, z]);
  // Behind the camera, by more than its size. In S³ light comes round from there. In H³ z is sinh of
  // the distance from the plane of the camera.
  const reach = v.curvature < 0 ? Math.sinh(size / v.unit) : size / v.unit;
  if (v.curvature < 1 && z > reach) return undefined;
  return metres;
}

/** The level of detail for a figure standing at `frame`, or −1 if it is behind the camera. */
export function levelOfDetail(frame: Mat4, v: Viewpoint): number {
  const metres = apparentDistance(frame, v, 2.5);
  return metres === undefined ? -1 : LOD_METRES.filter((limit) => metres > limit).length;
}

/**
 * A bone's skinning matrix (three rows of an affine map, metres) in a pose: what the vertex
 * shader computes, for things that ride on a bone, such as a camera on the head.
 */
export function boneMatrix(
  data: Pick<SkinnedData, "palette" | "bones" | "walkFrames" | "idleFrames">,
  bone: number,
  pose: ClipPose,
): Float64Array {
  const out = new Float64Array(FLOATS_PER_BONE);
  const play = (first: number, frames: number, t: number, weight: number): void => {
    if (weight === 0) return;
    const f0 = Math.floor(t) % frames;
    const a = t - Math.floor(t);
    for (const [f, w] of [
      [f0, 1 - a],
      [(f0 + 1) % frames, a],
    ]) {
      const at = ((first + f) * data.bones + bone) * FLOATS_PER_BONE;
      for (let i = 0; i < FLOATS_PER_BONE; i++) out[i] += weight * w * data.palette[at + i];
    }
  };
  const walk = data.idleFrames > 0 ? pose.walk : 1;
  play(0, data.walkFrames, pose.walkTime, walk);
  play(data.walkFrames, data.idleFrames, pose.idleTime, 1 - walk);
  return out;
}

const VERTEX_BUFFERS: GPUVertexBufferLayout[] = [
  {
    arrayStride: SKINNED_VERTEX_BYTES,
    attributes: [
      { shaderLocation: 0, offset: 0, format: "float32x3" },
      { shaderLocation: 1, offset: 12, format: "snorm8x4" },
      { shaderLocation: 2, offset: 16, format: "unorm16x2" },
      { shaderLocation: 3, offset: 20, format: "uint8x4" },
      { shaderLocation: 4, offset: 24, format: "unorm8x4" },
    ],
  },
];

/** The level of detail that casts a figure's shadow, where the figure has so many. */
const CASTING_LEVEL = 2;

/** One kind of figure on the GPU, with its instances of this frame. */
export interface SkinnedMesh {
  setFigures(figures: readonly Figure[], from: Viewpoint): void;
  /** Who casts a shadow, in the picture or not, among the things that move. */
  setCasters(figures: readonly Figure[]): void;
}

interface GpuSkinnedMesh extends SkinnedMesh {
  readonly vertexBuffer: GPUBuffer;
  readonly indexBuffer: GPUBuffer;
  readonly lods: readonly LevelOfDetail[];
  readonly figures: FigureBuffer;
  readonly casters: FigureBuffer;
}

/**
 * Draws crowds of skinned figures in S³, E³ or H³: one instanced draw per kind of figure and
 * level of detail.
 */
export class SkinnedPipeline implements PassDrawer {
  private readonly pipeline: GPURenderPipeline;
  private readonly casts?: GPURenderPipeline;
  private readonly meshLayout: GPUBindGroupLayout;
  private readonly figureLayout: GPUBindGroupLayout;
  private readonly sampler: GPUSampler;
  private readonly meshes: (GpuSkinnedMesh & { readonly meshGroup: GPUBindGroup })[] = [];
  private readonly resources: { destroy(): void }[] = [];

  constructor(
    private readonly gpu: Gpu,
    renderer: CurvedRenderer,
  ) {
    const device = gpu.device;
    const module = device.createShaderModule({ label: "skinned", code: skinnedShader });
    this.meshLayout = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: "read-only-storage" } },
        { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: {} },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: {} },
        { binding: 3, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
      ],
    });
    this.figureLayout = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: "read-only-storage" } },
      ],
    });
    this.pipeline = device.createRenderPipeline({
      label: "skinned",
      layout: device.createPipelineLayout({
        bindGroupLayouts: [renderer.frameLayout, this.meshLayout, this.figureLayout],
      }),
      vertex: {
        module,
        entryPoint: "vs",
        constants: renderer.constants,
        buffers: VERTEX_BUFFERS,
      },
      fragment: {
        module,
        entryPoint: "fs",
        constants: renderer.constants,
        targets: [{ format: gpu.format }],
      },
      primitive: { topology: "triangle-list", cullMode: "none" },
      depthStencil: { format: gpu.depthFormat, depthWriteEnabled: true, depthCompare: "less" },
      multisample: { count: gpu.sampleCount, alphaToCoverageEnabled: gpu.sampleCount > 1 },
    });
    if (renderer.shadows)
      this.casts = device.createRenderPipeline({
        label: "shadows of figures",
        layout: device.createPipelineLayout({
          bindGroupLayouts: [renderer.shadows.casterLayout, this.meshLayout, this.figureLayout],
        }),
        vertex: {
          module: device.createShaderModule({
            label: "shadows of figures",
            code: skinnedCasterShader,
          }),
          entryPoint: "vs",
          buffers: VERTEX_BUFFERS,
        },
        primitive: { topology: "triangle-list", cullMode: "none" },
        depthStencil: renderer.shadows.depth,
      });
    this.sampler = device.createSampler({
      magFilter: "linear",
      minFilter: "linear",
      mipmapFilter: "linear",
      maxAnisotropy: 4,
    });
  }

  /** Makes a figure to draw; the figure must outlive this pipeline. */
  createMesh(figure: SkinnedFigure): SkinnedMesh {
    const device = this.gpu.device;
    const { lods } = figure;
    const meshGroup = device.createBindGroup({
      layout: this.meshLayout,
      entries: [
        { binding: 0, resource: { buffer: figure.palette } },
        { binding: 1, resource: { buffer: figure.clip } },
        { binding: 2, resource: figure.texture.createView() },
        { binding: 3, resource: this.sampler },
      ],
    });
    const buffer = () => new FigureBuffer(device, this.figureLayout, lods.length);
    const [instances, casters] = [buffer(), buffer()];
    this.resources.push(instances, casters);
    const casting = Math.min(CASTING_LEVEL, lods.length - 1);
    const mesh = {
      vertexBuffer: figure.vertexBuffer,
      indexBuffer: figure.indexBuffer,
      lods,
      meshGroup,
      figures: instances,
      casters,
      setFigures: (figures: readonly Figure[], from: Viewpoint) =>
        instances.write(figures, (f) => levelOfDetail(f.frame, from)),
      setCasters: (figures: readonly Figure[]) => casters.write(figures, () => casting),
    };
    this.meshes.push(mesh);
    return mesh;
  }

  draw(pass: GPURenderPassEncoder): void {
    this.drawAll(pass, this.pipeline, (m) => m.figures);
  }

  cast(pass: GPURenderPassEncoder, part: ShadowPart): void {
    if (this.casts && part === "moving") this.drawAll(pass, this.casts, (m) => m.casters);
  }

  private drawAll(
    pass: GPURenderPassEncoder,
    pipeline: GPURenderPipeline,
    figuresOf: (m: GpuSkinnedMesh) => FigureBuffer,
  ): void {
    pass.setPipeline(pipeline);
    for (const m of this.meshes) {
      const { counts, bindGroup } = figuresOf(m);
      if (counts.every((n) => n === 0)) continue;
      pass.setBindGroup(1, m.meshGroup);
      pass.setBindGroup(2, bindGroup);
      pass.setVertexBuffer(0, m.vertexBuffer);
      pass.setIndexBuffer(m.indexBuffer, "uint16");
      let firstIndex = 0;
      let baseVertex = 0;
      let firstFigure = 0;
      m.lods.forEach((lod, i) => {
        if (counts[i] > 0)
          pass.drawIndexed(lod.indices, counts[i], firstIndex, baseVertex, firstFigure);
        firstIndex += lod.indices;
        baseVertex += lod.vertices;
        firstFigure += counts[i];
      });
    }
  }

  dispose(): void {
    for (const r of this.resources) r.destroy();
    this.resources.length = 0;
    this.meshes.length = 0;
  }
}

/** A figure on the graphics card: what stays the same whichever world draws it. */
export class SkinnedFigure {
  readonly lods: readonly LevelOfDetail[];
  readonly texture: GPUTexture;
  readonly palette: GPUBuffer;
  readonly clip: GPUBuffer;
  readonly vertexBuffer: GPUBuffer;
  readonly indexBuffer: GPUBuffer;

  /** Call `mipChain` on the atlas first (it needs awaiting). */
  constructor({ device }: Gpu, data: Omit<SkinnedData, "atlas">, mips: readonly ImageBitmap[]) {
    this.lods = data.lods;
    this.texture = device.createTexture({
      size: [mips[0].width, mips[0].height],
      mipLevelCount: mips.length,
      format: "rgba8unorm",
      usage:
        GPUTextureUsage.TEXTURE_BINDING |
        GPUTextureUsage.COPY_DST |
        GPUTextureUsage.RENDER_ATTACHMENT,
    });
    mips.forEach((source, mipLevel) =>
      device.queue.copyExternalImageToTexture({ source }, { texture: this.texture, mipLevel }, [
        source.width,
        source.height,
      ]),
    );
    const buffer = (data: ArrayBufferView<ArrayBuffer>, usage: GPUBufferUsageFlags): GPUBuffer => {
      const size = Math.ceil(data.byteLength / 4) * 4;
      const b = device.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST });
      device.queue.writeBuffer(b, 0, data);
      return b;
    };
    this.palette = buffer(data.palette, GPUBufferUsage.STORAGE);
    this.clip = buffer(
      new Uint32Array([data.bones, data.walkFrames, data.idleFrames, 0]),
      GPUBufferUsage.UNIFORM,
    );
    this.vertexBuffer = buffer(data.vertices, GPUBufferUsage.VERTEX);
    this.indexBuffer = buffer(data.indices, GPUBufferUsage.INDEX);
  }

  dispose(): void {
    const { texture, palette, clip, vertexBuffer, indexBuffer } = this;
    for (const r of [texture, palette, clip, vertexBuffer, indexBuffer]) r.destroy();
  }
}

/** The atlas at full size and halved again and again (WebGPU does not make mipmaps itself). */
export async function mipChain(atlas: ImageBitmap, levels = MIP_LEVELS): Promise<ImageBitmap[]> {
  const rest = Array.from({ length: levels - 1 }, (_, i) =>
    createImageBitmap(atlas, {
      resizeWidth: atlas.width >> (i + 1),
      resizeHeight: atlas.height >> (i + 1),
      resizeQuality: "high",
      premultiplyAlpha: "none",
    }),
  );
  return [atlas, ...(await Promise.all(rest))];
}

/**
 * The figure with a further, much simpler level of detail, made from its last one: of all vertices
 * in one cell of a grid (`cell` metres) that hang on the same bone, the one furthest out stands for
 * the rest, so that nobody gets thinner, and the triangles that this flattens go.
 */
export function withCoarser<T extends Omit<SkinnedData, "atlas">>(data: T, cell: number): T {
  const total = (key: keyof LevelOfDetail): number => data.lods.reduce((n, l) => n + l[key], 0);
  const last = data.lods[data.lods.length - 1];
  const [allVertices, allIndices] = [total("vertices"), total("indices")];
  const start = (allVertices - last.vertices) * SKINNED_VERTEX_BYTES;
  const v = new DataView(data.vertices.buffer, data.vertices.byteOffset + start);
  const placeOf = (i: number): number[] =>
    [0, 4, 8].map((o) => v.getFloat32(i * SKINNED_VERTEX_BYTES + o, true));
  const boneOf = (i: number): number => v.getUint8(i * SKINNED_VERTEX_BYTES + 20);
  const middles = new Map<number, number[]>();
  for (let i = 0; i < last.vertices; i++) {
    const m = middles.get(boneOf(i)) ?? [0, 0, 0, 0];
    middles.set(boneOf(i), [...placeOf(i).map((x, a) => m[a] + x), m[3] + 1]);
  }
  const cells = new Map<string, number>();
  const kept: number[] = [];
  const reach: number[] = [];
  const cellOf = Array.from({ length: last.vertices }, (_, i) => {
    const place = placeOf(i);
    const [x, y, z, n] = middles.get(boneOf(i))!;
    const out = Math.hypot(place[0] - x / n, place[1] - y / n, place[2] - z / n);
    const key = [...place.map((p) => Math.round(p / cell)), boneOf(i)].join();
    const c = cells.get(key) ?? kept.length;
    cells.set(key, c);
    if (c === kept.length || out > reach[c]) {
      kept[c] = i;
      reach[c] = out;
    }
    return c;
  });
  const indices: number[] = [];
  for (let t = allIndices - last.indices; t < allIndices; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => cellOf[data.indices[t + k]]);
    if (a !== b && b !== c && c !== a) indices.push(a, b, c);
  }
  const vertices = new Uint8Array((allVertices + kept.length) * SKINNED_VERTEX_BYTES);
  vertices.set(data.vertices.subarray(0, allVertices * SKINNED_VERTEX_BYTES));
  kept.forEach((i, n) => {
    const from = start + i * SKINNED_VERTEX_BYTES;
    vertices.set(
      data.vertices.subarray(from, from + SKINNED_VERTEX_BYTES),
      (allVertices + n) * SKINNED_VERTEX_BYTES,
    );
  });
  // An even number, because GPU buffers are written in whole 32-bit words.
  const all = new Uint16Array(Math.ceil((allIndices + indices.length) / 2) * 2);
  all.set(data.indices.subarray(0, allIndices));
  all.set(indices, allIndices);
  return {
    ...data,
    vertices,
    indices: all,
    lods: [...data.lods, { vertices: kept.length, indices: indices.length }],
  };
}

/** A growable storage buffer of figures, sorted by level of detail. */
class FigureBuffer {
  readonly counts: number[];
  bindGroup: GPUBindGroup;
  private buffer: GPUBuffer;
  private data = new Float32Array(16 * FLOATS_PER_FIGURE);

  constructor(
    private readonly device: GPUDevice,
    private readonly layout: GPUBindGroupLayout,
    levels: number,
  ) {
    this.counts = new Array<number>(levels).fill(0);
    [this.buffer, this.bindGroup] = this.allocate();
  }

  private allocate(): [GPUBuffer, GPUBindGroup] {
    const buffer = this.device.createBuffer({
      size: this.data.byteLength,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    const entries = [{ binding: 0, resource: { buffer } }];
    return [buffer, this.device.createBindGroup({ layout: this.layout, entries })];
  }

  /** `levelOf` gives the level of detail of a figure, or −1 to leave it out. */
  write(figures: readonly Figure[], levelOf: (f: Figure) => number): void {
    const byLevel: Figure[][] = this.counts.map(() => []);
    for (const f of figures) {
      const level = levelOf(f);
      if (level >= 0) byLevel[Math.min(level, byLevel.length - 1)].push(f);
    }
    byLevel.forEach((fs, level) => (this.counts[level] = fs.length));
    const count = this.counts.reduce((a, b) => a + b, 0);
    if (count * FLOATS_PER_FIGURE > this.data.length) {
      this.data = new Float32Array(2 * count * FLOATS_PER_FIGURE);
      this.buffer.destroy();
      [this.buffer, this.bindGroup] = this.allocate();
    }
    let at = 0;
    for (const f of byLevel.flat()) {
      this.data.set(f.frame, at);
      this.data[at + 16] = f.walkTime;
      this.data[at + 17] = f.idleTime;
      this.data[at + 18] = f.walk;
      this.data[at + 19] = f.brightness ?? 1;
      this.data.set(f.velocity ?? AT_REST, at + 20);
      this.data[at + 23] = f.pace ?? 0;
      at += FLOATS_PER_FIGURE;
    }
    if (at > 0) this.device.queue.writeBuffer(this.buffer, 0, this.data, 0, at);
  }

  destroy(): void {
    this.buffer.destroy();
  }
}
