import { TILE, tile } from "./field";
import { PARAMS_LENGTH } from "./params";
import { wallShader } from "./shaders";

/** A number as a 16-bit float (without the smallest ones, which become 0). */
export function toHalf(x: number): number {
  const sign = x < 0 || Object.is(x, -0) ? 0x8000 : 0;
  const a = Math.abs(x);
  if (a < 2 ** -14) return sign;
  let e = Math.floor(Math.log2(a));
  let m = Math.round((a / 2 ** e - 1) * 1024);
  if (m === 1024) [m, e] = [0, e + 1];
  return sign | ((e + 15) << 10) | m;
}

/** The noise on the graphics card, which can read between its points by itself. */
export class TileTexture {
  readonly texture: GPUTexture;
  readonly view: GPUTextureView;
  readonly sampler: GPUSampler;

  constructor(device: GPUDevice) {
    const size = [TILE, TILE, TILE];
    this.texture = device.createTexture({
      label: "noise",
      size,
      dimension: "3d",
      format: "rgba16float",
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    device.queue.writeTexture(
      { texture: this.texture },
      Uint16Array.from(tile(), toHalf),
      { bytesPerRow: 8 * TILE, rowsPerImage: TILE },
      size,
    );
    this.view = this.texture.createView();
    this.sampler = device.createSampler({
      ...{ addressModeU: "repeat", addressModeV: "repeat", addressModeW: "repeat" },
      ...{ magFilter: "linear", minFilter: "linear" },
    });
  }

  dispose(): void {
    this.texture.destroy();
  }
}

/** Meshes along each side of the net of light. As in wgsl/wall.wgsl. */
const NET = 1024;
/** Points along each side of the map of light. */
const MAP = 1024;

/** The sunlight on the wall, worked out anew when the noise or the wall changes; see wgsl/wall.wgsl. */
export class WallLight {
  readonly view: GPUTextureView;
  private readonly texture: GPUTexture;
  private readonly uniforms: GPUBuffer;
  private readonly net: GPUBuffer;
  private readonly bound: readonly [GPUBindGroup, GPUBindGroup];
  private readonly data = new Float32Array(PARAMS_LENGTH);
  private shown = "";

  private constructor(
    private readonly device: GPUDevice,
    noise: TileTexture,
    private readonly follow: GPUComputePipeline,
    private readonly draw: GPURenderPipeline,
  ) {
    const label = "light on the wall";
    this.texture = device.createTexture({
      label,
      size: [MAP, MAP],
      format: "r16float",
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    this.view = this.texture.createView();
    this.uniforms = device.createBuffer({
      label,
      size: this.data.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.net = device.createBuffer({
      label,
      size: 16 * (NET + 1) ** 2,
      usage: GPUBufferUsage.STORAGE,
    });
    const group = (
      p: GPUComputePipeline | GPURenderPipeline,
      entries: Record<number, GPUBindingResource>,
    ) =>
      device.createBindGroup({
        layout: p.getBindGroupLayout(0),
        entries: Object.entries(entries).map(([b, resource]) => ({ binding: +b, resource })),
      });
    const net = { buffer: this.net };
    this.bound = [
      group(follow, { 0: { buffer: this.uniforms }, 1: net, 10: noise.view, 11: noise.sampler }),
      group(draw, { 2: net }),
    ];
  }

  static async create(device: GPUDevice, noise: TileTexture): Promise<WallLight> {
    const label = "light on the wall";
    const module = device.createShaderModule({ label, code: wallShader });
    const add = { srcFactor: "one", dstFactor: "one", operation: "add" } as const;
    const [follow, draw] = await Promise.all([
      device.createComputePipelineAsync({
        label,
        layout: "auto",
        compute: { module, entryPoint: "follow_cs" },
      }),
      device.createRenderPipelineAsync({
        label,
        layout: "auto",
        vertex: { module, entryPoint: "wall_vs" },
        fragment: {
          module,
          entryPoint: "wall_fs",
          targets: [{ format: "r16float", blend: { color: add, alpha: add } }],
        },
        primitive: { topology: "triangle-list" },
      }),
    ]);
    return new WallLight(device, noise, follow, draw);
  }

  /** Brings it up to date. `key` names all that it depends on; `write` fills in the uniforms. */
  update(encoder: GPUCommandEncoder, key: string, write: (d: Float32Array) => void): void {
    if (key === this.shown) return;
    this.shown = key;
    write(this.data);
    this.device.queue.writeBuffer(this.uniforms, 0, this.data);
    const compute = encoder.beginComputePass();
    compute.setPipeline(this.follow);
    compute.setBindGroup(0, this.bound[0]);
    const groups = Math.ceil((NET + 1) / 8);
    compute.dispatchWorkgroups(groups, groups);
    compute.end();
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        { view: this.view, clearValue: [0, 0, 0, 0], loadOp: "clear", storeOp: "store" },
      ],
    });
    pass.setPipeline(this.draw);
    pass.setBindGroup(0, this.bound[1]);
    pass.draw(6 * NET * NET);
    pass.end();
  }

  dispose(): void {
    this.texture.destroy();
    this.uniforms.destroy();
    this.net.destroy();
  }
}
