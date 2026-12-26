import type { V3 } from "../../relativity/worldline";
import type { PassDrawer } from "./renderer";

/** Nothing that casts a shadow is higher than this (m). */
const HIGHEST = 100;
/** Texels along a side of each map. */
const TEXELS = 2048;

/**
 * The parts of the shadow map: around the camera in fine detail, further out in coarse, and what
 * moves. `side` is in metres. The middle of a part moves in whole `step`s, which are whole texels,
 * so that the edges of shadows do not crawl as you walk.
 */
const PARTS = [
  { name: "near", side: 96, step: 12, lift: 0.05 },
  { name: "far", side: 512, step: 64, lift: 0.3 },
  { name: "moving", side: 128, step: 8, lift: 0.06 },
] as const;

export type ShadowPart = (typeof PARTS)[number]["name"];
export type StillPart = Exclude<ShadowPart, "moving">;
export const SHADOW_PARTS = PARTS.map((p) => p.name);

/** How things in motion are seen (`Laws` in relativity/wgsl/motion.wgsl). */
export interface MotionLaws {
  /** Light takes its time, so that things are seen where they were; else where they are now. */
  readonly delay: boolean;
  /** What moves is shorter than at rest. */
  readonly contraction: boolean;
}

/** The camera in the world, whose axes are x east, y up and z south. */
export interface ShadowView {
  /** East, up and south in camera axes. */
  readonly axes: readonly [V3, V3, V3];
  readonly eye: V3;
  readonly laws: MotionLaws;
}

/** A part of the map that has to be drawn again: what stands around `middle` belongs on it. */
export interface DuePart {
  readonly part: StillPart;
  readonly middle: readonly [number, number];
  /** Half its side (m). */
  readonly half: number;
}

const FLOATS_PER_CASTER = 28;

/**
 * Shadow maps (Williams 1978) of the sun for a flat world with level ground. Three layers of one depth texture:
 * two hold what stands still, near and far, and stay as they are until you have moved on, and one
 * holds what moves and is drawn every frame. See wgsl/sunmap.wgsl for the map itself.
 */
export class SunShadows {
  /** Bind group 0 of the pipelines that draw into the maps. */
  readonly casterLayout: GPUBindGroupLayout;
  readonly uniform: GPUBuffer;
  readonly texture: GPUTexture;
  /** The state of depth for those pipelines. */
  readonly depth: GPUDepthStencilState = {
    format: "depth16unorm",
    depthWriteEnabled: true,
    depthCompare: "less",
  };
  private readonly casters: readonly {
    buffer: GPUBuffer;
    group: GPUBindGroup;
    view: GPUTextureView;
  }[];
  private readonly middles: ([number, number] | undefined)[] = [undefined, undefined, undefined];
  private readonly slope: readonly [number, number];
  private made: unknown;

  constructor(
    private readonly device: GPUDevice,
    /** The way to the sun: east, up, south. */
    private readonly sun: V3,
  ) {
    this.slope = [sun[0] / sun[1], sun[2] / sun[1]];
    this.texture = device.createTexture({
      label: "shadows",
      size: [TEXELS, TEXELS, PARTS.length],
      format: this.depth.format,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
    const usage = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST;
    this.uniform = device.createBuffer({ size: 4 * 28, usage });
    this.casterLayout = device.createBindGroupLayout({
      entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: {} }],
    });
    this.casters = PARTS.map((_, layer) => {
      const buffer = device.createBuffer({ size: 4 * FLOATS_PER_CASTER, usage });
      return {
        buffer,
        group: device.createBindGroup({
          layout: this.casterLayout,
          entries: [{ binding: 0, resource: { buffer } }],
        }),
        view: this.texture.createView({
          dimension: "2d",
          baseArrayLayer: layer,
          arrayLayerCount: 1,
        }),
      };
    });
  }

  /**
   * The parts that no longer reach far enough around the camera. All of them are due when `made`,
   * anything that stands for what there is to draw, has changed.
   */
  due({ eye }: ShadowView, made: unknown): DuePart[] {
    const all = made !== this.made;
    this.made = made;
    const out: DuePart[] = [];
    PARTS.forEach(({ name, side, step }, i) => {
      const at = [eye[0], eye[2]].map((x) => step * Math.round(x / step)) as [number, number];
      const old = this.middles[i];
      // Some way past the halfway line, so that standing on it does not draw the part over and over.
      const near =
        old && Math.max(Math.abs(eye[0] - old[0]), Math.abs(eye[2] - old[1])) < 0.7 * step;
      if (near && !all) return;
      this.middles[i] = at;
      if (name !== "moving") out.push({ part: name, middle: at, half: side / 2 });
    });
    return out;
  }

  /** Lets the sun shine through everything. */
  hide(): void {
    const data = new Float32Array(28);
    // Out of everyone's reach, so that no place is on any part.
    PARTS.forEach((_, i) => data.set([1e6, 1e6, 1, 0], 16 + 4 * i));
    this.device.queue.writeBuffer(this.uniform, 0, data);
    this.made = undefined;
  }

  /** Tells the shaders of the picture where the maps are. Call after `due`. */
  look({ axes, eye, laws }: ShadowView): void {
    const data = new Float32Array(28);
    data.set(this.map(axes, eye[1]));
    PARTS.forEach(({ side, lift }, i) => {
      const [x, z] = this.middles[i] ?? [0, 0];
      data.set([x - eye[0], z - eye[2], 2 / side, lift], 16 + 4 * i);
    });
    this.device.queue.writeBuffer(this.uniform, 0, data);
    // What moves is given in camera coordinates.
    const [x, z] = this.middles[2] ?? [0, 0];
    const sun = [0, 1, 2].map((i) => axes.reduce((s, a, j) => s + a[i] * this.sun[j], 0));
    this.setCaster(2, this.map(axes, eye[1]), sun, [x - eye[0], z - eye[2]], laws);
    // What stands still is given from the middle of its map, along the axes of the world.
    const plain = this.map([[1, 0, 0], [0, 1, 0], [0, 0, 1]], 0); // prettier-ignore
    for (const layer of [0, 1]) this.setCaster(layer, plain, this.sun, [0, 0], laws);
  }

  private map([east, up, south]: ShadowView["axes"], height: number): number[] {
    return [...east, 0, ...up, height, ...south, 0, ...this.slope, 1 / HIGHEST, 0];
  }

  private setCaster(
    layer: number,
    map: readonly number[],
    sun: readonly number[],
    middle: readonly [number, number],
    { delay, contraction }: MotionLaws,
  ): void {
    const place = [...middle, 2 / PARTS[layer].side, 0];
    const data = Float32Array.of(
      ...[...map, ...sun, 0, ...place],
      ...[Number(delay), Number(contraction), 0, 0],
    );
    this.device.queue.writeBuffer(this.casters[layer].buffer, 0, data);
  }

  /** Draws a part of the map anew with what `drawers` have for it. */
  draw(encoder: GPUCommandEncoder, part: ShadowPart, drawers: readonly PassDrawer[]): void {
    const { view, group } = this.casters[SHADOW_PARTS.indexOf(part)];
    const pass = encoder.beginRenderPass({
      label: `shadows, ${part}`,
      colorAttachments: [],
      depthStencilAttachment: {
        view,
        depthClearValue: 1,
        depthLoadOp: "clear",
        depthStoreOp: "store",
      },
    });
    pass.setBindGroup(0, group);
    for (const d of drawers) d.cast?.(pass, part);
    pass.end();
  }

  dispose(): void {
    this.texture.destroy();
    this.uniform.destroy();
    for (const c of this.casters) c.buffer.destroy();
  }
}
