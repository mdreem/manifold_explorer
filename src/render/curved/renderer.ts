import { FLOATS_PER_INSTANCE } from "./instances";
import type { Mat4 } from "../../math/mat4";
import type { Space } from "../../math/space";
import type { Gpu, RenderTarget } from "../../shell/case";
import { FLOATS_PER_VERTEX, type MeshData } from "./mesh-data";
import type { ObserverBoost } from "../../math/boost";
import { blackbodyTable } from "../../bh/blackbody";
import { movingTexture, shiftSampler, shiftTexture } from "../../relativity/shift-texture";
import { type MotionLaws, type ShadowPart, SunShadows } from "./sun-shadows";
import type { V3 } from "../../relativity/worldline";
import { curvedShader, skyShader } from "./shaders";

export interface GpuMesh {
  readonly vertexBuffer: GPUBuffer;
  readonly indexBuffer: GPUBuffer;
  readonly indexCount: number;
}

/** A growable storage buffer of instances (model matrix + colour) with its bind group. */
export class InstanceSet {
  buffer: GPUBuffer;
  bindGroup: GPUBindGroup;
  count = 0;
  private capacity: number;

  constructor(
    private readonly device: GPUDevice,
    private readonly layout: GPUBindGroupLayout,
    capacity = 16,
  ) {
    this.capacity = Math.max(1, capacity);
    this.buffer = this.allocate();
    this.bindGroup = this.bind();
  }

  private allocate(): GPUBuffer {
    return this.device.createBuffer({
      size: this.capacity * FLOATS_PER_INSTANCE * 4,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
  }

  private bind(): GPUBindGroup {
    return this.device.createBindGroup({
      layout: this.layout,
      entries: [{ binding: 0, resource: { buffer: this.buffer } }],
    });
  }

  /**
   * Replaces the contents with `data` (FLOATS_PER_INSTANCE floats per instance). If only the
   * instances from `changed[0]` up to before `changed[1]` differ from the last time, only those
   * are sent.
   */
  write(
    data: Float32Array,
    count = data.length / FLOATS_PER_INSTANCE,
    changed: readonly [from: number, to: number] = [0, count],
  ): void {
    let [from, to] = changed;
    if (count > this.capacity) {
      [from, to] = [0, count];
      this.buffer.destroy();
      this.capacity = Math.max(count, this.capacity * 2);
      this.buffer = this.allocate();
      this.bindGroup = this.bind();
    }
    this.count = count;
    if (to > from) {
      const bytes = FLOATS_PER_INSTANCE * 4;
      this.device.queue.writeBuffer(
        this.buffer,
        from * bytes,
        data.buffer,
        data.byteOffset + from * bytes,
        (to - from) * bytes,
      );
    }
  }

  destroy(): void {
    this.buffer.destroy();
  }
}

/** Part of the target to draw into, for side-by-side views. */
export interface Pane {
  /** x, y, width, height in target pixels. */
  readonly viewport: readonly [number, number, number, number];
  /** Keep what earlier panes drew (every pane after the first). */
  readonly load?: boolean;
  /** Keep the multisampled colour for a later pane (every pane but the last). */
  readonly store?: boolean;
}

export interface DrawItem {
  readonly mesh: GpuMesh;
  readonly instances: InstanceSet;
}

/**
 * Draws things the instanced-mesh pipeline cannot (e.g. skinned people) inside the renderer's
 * pass. Called once per image (direct, antipodal), with the frame's bind group 0 already set.
 */
export interface PassDrawer {
  draw(pass: GPURenderPassEncoder): void;
  /** Draws what casts a shadow into a part of the shadow map, whose bind group 0 is set. */
  cast?(pass: GPURenderPassEncoder, part: ShadowPart): void;
}

export interface FrameParams {
  /** World to camera: the inverse (transpose) of the camera frame. */
  readonly view: Mat4;
  /** Vertical field of view in radians. */
  readonly fovY: number;
  readonly radius: number;
  readonly time: number;
  readonly fogColor: readonly [number, number, number];
  /** Fog density per unit of geodesic length (scaled by the radius). */
  readonly fogDensity: number;
  /** Lamp position in camera coordinates and its colour·power, or undefined. */
  readonly lamp?: {
    position: ArrayLike<number>;
    color: readonly [number, number, number];
    /**
     * At infinity: an ideal point (null vector) in H³, a direction (w = 0) in E³. In H³ its
     * negative is light that runs the other way, towards that point.
     */
    atInfinity?: boolean;
    /** In S³: its light also comes the long way round, so it reaches both sides of everything. */
    bothWays?: boolean;
  };
  /** Lower bound for sin²(d) in the lamp falloff, so light near the lamp stays finite. */
  readonly lampFloor?: number;
  readonly headlight: number;
  readonly ambient: number;
  /**
   * Extra even light on skinned figures, as if bounced off the ground and the sky: with a lamp
   * overhead, faces and clothes, which are mostly upright, would be nearly black.
   */
  readonly figureFill?: number;
  readonly antipodal: boolean;
  /** Sectional curvature sign of the space: +1 for S³ (default), 0 for E³, −1 for H³. */
  readonly curvature?: 1 | 0 | -1;
  /** Geodesic distance (in units of the radius) that maps to the far plane; 2π for S³. */
  readonly maxDistance?: number;
  /** Light lost per unit of geodesic distance (as exp(−dimming · d)), e.g. to walls crossed. */
  readonly dimming?: number;
  /** Geodesic distance by which everything has faded into the background; none by default. */
  readonly endDistance?: number;
  /** The view of an observer flying past the camera, in camera coordinates; at rest by default. */
  readonly boost?: ObserverBoost;
  /** How light is turned into a picture; only for a renderer made with `spectral`. */
  readonly light?: SpectralLight;
}

/** The spectral model of colour (src/relativity/spectrum.ts), with an exposure like a camera's. */
export interface SpectralLight {
  /** Whether the relative brightness of shifted light changes too, not only its colour. */
  readonly beaming: boolean;
  /** What light is multiplied by; 1 shows a scene at rest as every other world does. */
  readonly exposure: number;
  /** The share of the light at rest that is shown in grey where less arrives; 0 by default. */
  readonly inTheDark?: number;
  /** What is left out of the picture; nothing by default. */
  readonly effects?: Partial<Effects>;
}

/** Parts of relativity that can be switched off one by one, to see what each of them does. */
export interface Effects extends MotionLaws {
  /** Light from things comes in from further ahead for an observer who moves. */
  readonly aberration: boolean;
  /** Things glow by their own warmth. */
  readonly heat: boolean;
}

/**
 * Rasterizer for the constant-curvature spaces S³, E³ and H³ in their projective models.
 * In S³ it draws each item twice into one depth buffer: the direct pass and the antipodal pass.
 */
export interface RendererOptions {
  /** With the table for shifting colours by the spectral model, see `SpectralLight`. */
  readonly spectral?: boolean;
  /** For a world whose space never changes; its shaders are then made for that space only. */
  readonly curvature?: Space["curvature"];
  /** The way to a sun whose light casts shadows (east, up, south); for flat worlds only. */
  readonly sun?: V3;
}

export class CurvedRenderer {
  private readonly pipeline: GPURenderPipeline;
  private readonly skyPipeline: GPURenderPipeline;
  private readonly blackbody: GPUBuffer;
  private readonly shifts: GPUTexture;
  private readonly movingShifts: GPUTexture;
  /** The shadows, in a world with a `sun`. */
  readonly shadows?: SunShadows;
  private readonly noShadows: { destroy(): void }[] = [];
  private readonly frameBuffer: GPUBuffer;
  private readonly passBuffers: GPUBuffer[];
  private readonly frameBindGroups: GPUBindGroup[];
  readonly instanceLayout: GPUBindGroupLayout;
  /** Bind group 0: the frame and the image being drawn, for pipelines of a `PassDrawer`. */
  readonly frameLayout: GPUBindGroupLayout;
  /** For every pipeline of a `PassDrawer` whose shader includes curved/scene. */
  readonly constants: Record<string, number>;
  private readonly frameData = new Float32Array(16 + 4 * 11);
  private readonly meshes = new Set<GpuMesh>();

  constructor(
    private readonly gpu: Gpu,
    { spectral = false, curvature, sun }: RendererOptions = {},
  ) {
    this.constants = {
      SPECTRAL: spectral ? 1 : 0,
      SHADOWS: sun ? 1 : 0,
      ...(curvature === undefined ? {} : { CURVATURE: curvature }),
    };
    const device = gpu.device;
    const module = device.createShaderModule({ label: "curved", code: curvedShader });
    this.frameLayout = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: {} },
        { binding: 1, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: {} },
        {
          binding: 2,
          visibility: GPUShaderStage.FRAGMENT,
          buffer: { type: "read-only-storage" },
        },
        {
          binding: 4,
          visibility: GPUShaderStage.FRAGMENT,
          texture: {},
        },
        { binding: 5, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
        { binding: 6, visibility: GPUShaderStage.FRAGMENT, texture: {} },
        { binding: 7, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: {} },
        {
          binding: 8,
          visibility: GPUShaderStage.FRAGMENT,
          texture: { sampleType: "depth", viewDimension: "2d-array" },
        },
        { binding: 9, visibility: GPUShaderStage.FRAGMENT, sampler: { type: "comparison" } },
      ],
    });
    this.instanceLayout = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: "read-only-storage" } },
      ],
    });
    this.pipeline = device.createRenderPipeline({
      label: "curved",
      layout: device.createPipelineLayout({
        bindGroupLayouts: [this.frameLayout, this.instanceLayout],
      }),
      vertex: {
        module,
        constants: this.constants,
        entryPoint: "vs",
        buffers: [
          {
            arrayStride: FLOATS_PER_VERTEX * 4,
            attributes: [
              { shaderLocation: 0, offset: 0, format: "float32x4" },
              { shaderLocation: 1, offset: 16, format: "float32x4" },
              { shaderLocation: 2, offset: 32, format: "float32x2" },
            ],
          },
        ],
      },
      fragment: {
        module,
        entryPoint: "fs",
        constants: this.constants,
        targets: [{ format: gpu.format }],
      },
      // No culling: in S³ the far image of an object shows its other side.
      primitive: { topology: "triangle-list", cullMode: "none" },
      depthStencil: { format: gpu.depthFormat, depthWriteEnabled: true, depthCompare: "less" },
      multisample: { count: gpu.sampleCount },
    });
    const sky = device.createShaderModule({ label: "sky", code: skyShader });
    this.skyPipeline = device.createRenderPipeline({
      label: "sky",
      layout: device.createPipelineLayout({ bindGroupLayouts: [this.frameLayout] }),
      vertex: { module: sky, entryPoint: "vs_sky" },
      fragment: { module: sky, entryPoint: "fs_sky", targets: [{ format: gpu.format }] },
      primitive: { topology: "triangle-list" },
      depthStencil: {
        format: gpu.depthFormat,
        depthWriteEnabled: false,
        depthCompare: "less-equal",
      },
      multisample: { count: gpu.sampleCount },
    });
    const lut = blackbodyTable();
    this.blackbody = device.createBuffer({
      size: lut.byteLength,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(this.blackbody, 0, lut);
    this.shifts = shiftTexture(device, spectral);
    this.movingShifts = movingTexture(device, spectral);
    const sampler = shiftSampler(device);
    this.shadows = sun && new SunShadows(device, sun);
    const { uniform, texture } = this.shadows ?? this.withoutShadows();
    const shadowSampler = device.createSampler({
      compare: "less-equal",
      magFilter: "linear",
      minFilter: "linear",
    });
    this.frameBuffer = device.createBuffer({
      size: this.frameData.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.passBuffers = [
      [1, 0],
      [-1, Math.PI],
    ].map(([sign, offset]) => {
      const b = device.createBuffer({
        size: 16,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });
      device.queue.writeBuffer(b, 0, new Float32Array([sign, offset, 0, 0]));
      return b;
    });
    this.frameBindGroups = this.passBuffers.map((pb) =>
      device.createBindGroup({
        layout: this.frameLayout,
        entries: [
          { binding: 0, resource: { buffer: this.frameBuffer } },
          { binding: 1, resource: { buffer: pb } },
          { binding: 2, resource: { buffer: this.blackbody } },
          { binding: 4, resource: this.shifts.createView() },
          { binding: 5, resource: sampler },
          { binding: 6, resource: this.movingShifts.createView() },
          { binding: 7, resource: { buffer: uniform } },
          { binding: 8, resource: texture.createView({ dimension: "2d-array" }) },
          { binding: 9, resource: shadowSampler },
        ],
      }),
    );
  }

  /** Something to bind where the shaders of a world without shadows expect them. */
  private withoutShadows(): Pick<SunShadows, "uniform" | "texture"> {
    const uniform = this.gpu.device.createBuffer({ size: 112, usage: GPUBufferUsage.UNIFORM });
    const texture = this.gpu.device.createTexture({
      size: [1, 1, 1],
      format: "depth16unorm",
      usage: GPUTextureUsage.TEXTURE_BINDING,
    });
    this.noShadows.push(uniform, texture);
    return { uniform, texture };
  }

  createMesh(data: MeshData): GpuMesh {
    const device = this.gpu.device;
    const vertexBuffer = device.createBuffer({
      size: Math.max(16, data.vertices.byteLength),
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(vertexBuffer, 0, data.vertices);
    const indexBuffer = device.createBuffer({
      size: Math.max(16, data.indices.byteLength),
      usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(indexBuffer, 0, data.indices);
    const mesh = { vertexBuffer, indexBuffer, indexCount: data.indices.length };
    this.meshes.add(mesh);
    return mesh;
  }

  destroyMesh(mesh: GpuMesh): void {
    mesh.vertexBuffer.destroy();
    mesh.indexBuffer.destroy();
    this.meshes.delete(mesh);
  }

  createInstances(capacity = 16): InstanceSet {
    return new InstanceSet(this.gpu.device, this.instanceLayout, capacity);
  }

  render(
    encoder: GPUCommandEncoder,
    target: RenderTarget,
    frame: FrameParams,
    items: readonly DrawItem[],
    pane?: Pane,
    drawers: readonly PassDrawer[] = [],
  ): void {
    const f = this.frameData;
    for (let i = 0; i < 16; i++) f[i] = frame.view[i];
    const fy = 1 / Math.tan(frame.fovY / 2);
    const [vx, vy, vw, vh] = pane?.viewport ?? [0, 0, target.width, target.height];
    f.set([(fy * vh) / vw, fy, frame.radius, frame.time], 16);
    f.set([...frame.fogColor, frame.fogDensity], 20);
    if (frame.lamp) {
      f.set(Array.from(frame.lamp.position).slice(0, 4), 24);
      f.set([...frame.lamp.color, frame.lamp.atInfinity ? 2 : frame.lamp.bothWays ? 3 : 1], 28);
    } else {
      f.fill(0, 24, 32);
    }
    f.set([frame.headlight, frame.ambient, frame.lampFloor ?? 0.002, frame.figureFill ?? 0], 32);
    const curvature = frame.curvature ?? 1;
    f.set([curvature, 1 / (frame.maxDistance ?? 2 * Math.PI)], 36);
    f.set([frame.dimming ?? 0, frame.endDistance ?? 0], 38);
    const { u, gamma, doppler } = frame.boost ?? { u: [0, 0, 0], gamma: 1, doppler: false };
    const light = frame.light;
    f.set([...u, gamma], 40);
    if (light) f.set([0, light.beaming ? 1 : 0, light.exposure, doppler ? 1 : 0], 44);
    else f.set([doppler ? 1 : 0, 0, 0, 0], 44);
    f.set([vx, vy, vw, vh], 48);
    const {
      aberration = true,
      delay = true,
      contraction = true,
      heat = true,
    } = light?.effects ?? {};
    f.set([aberration, delay, contraction, heat].map(Number), 52);
    f[56] = light?.inTheDark ?? 0;
    this.gpu.device.queue.writeBuffer(this.frameBuffer, 0, f);

    const [r, g, b] = frame.fogColor;
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: target.colorView,
          resolveTarget: target.resolveView,
          clearValue: { r, g, b, a: 1 },
          // The first pane clears the whole target (so panes share one background colour);
          // later panes keep what the earlier ones drew.
          loadOp: pane?.load ? "load" : "clear",
          storeOp: pane?.store ? "store" : "discard",
        },
      ],
      depthStencilAttachment: {
        view: target.depthView,
        depthClearValue: 1,
        depthLoadOp: "clear",
        depthStoreOp: "discard",
      },
      timestampWrites: pane?.load ? undefined : target.timestampWrites,
    });
    if (pane) {
      pass.setViewport(vx, vy, vw, vh, 0, 1);
      pass.setScissorRect(vx, vy, vw, vh);
    }
    // Only S³ has a second, antipodal image of every point.
    const passes = frame.antipodal && (frame.curvature ?? 1) === 1 ? 2 : 1;
    for (let k = 0; k < passes; k++) {
      pass.setBindGroup(0, this.frameBindGroups[k]);
      pass.setPipeline(this.pipeline);
      for (const item of items) {
        if (item.instances.count === 0 || item.mesh.indexCount === 0) continue;
        pass.setBindGroup(1, item.instances.bindGroup);
        pass.setVertexBuffer(0, item.mesh.vertexBuffer);
        pass.setIndexBuffer(item.mesh.indexBuffer, "uint32");
        pass.drawIndexed(item.mesh.indexCount, item.instances.count);
      }
      for (const d of drawers) d.draw(pass);
    }
    // Last, at the far plane, so that it is only shaded where nothing covers it.
    if (doppler && !light) {
      pass.setBindGroup(0, this.frameBindGroups[0]);
      pass.setPipeline(this.skyPipeline);
      pass.draw(3);
    }
    pass.end();
  }

  dispose(): void {
    for (const m of [...this.meshes]) this.destroyMesh(m);
    this.frameBuffer.destroy();
    this.blackbody.destroy();
    this.shifts.destroy();
    this.movingShifts.destroy();
    this.shadows?.dispose();
    for (const x of this.noShadows) x.destroy();
    for (const b of this.passBuffers) b.destroy();
  }
}
