import type { TileTexture } from "./gpu";
import { PARAMS_LENGTH } from "./params";
import { fogShader } from "./shaders";

/** Pixels of the picture for each of the fog, across and down. It is soft, so few rays are enough. */
const COARSE = 4;
const FORMAT: GPUTextureFormat = "rgba16float";

/** Shows the dips and bumps of the noise as coloured fog over the finished picture; see wgsl/fog.wgsl. */
export class Fog {
  private readonly uniforms: GPUBuffer;
  private readonly between: GPUSampler;
  private readonly marching: GPUBindGroup;
  private readonly data = new Float32Array(PARAMS_LENGTH);
  private readonly drawn = new Float32Array(PARAMS_LENGTH);
  private texture?: GPUTexture;
  private laying?: GPUBindGroup;

  private constructor(
    private readonly device: GPUDevice,
    noise: TileTexture,
    private readonly march: GPURenderPipeline,
    private readonly lay: GPURenderPipeline,
  ) {
    this.uniforms = device.createBuffer({
      label: "fog",
      size: this.data.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.between = device.createSampler({ magFilter: "linear", minFilter: "linear" });
    this.marching = device.createBindGroup({
      layout: march.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniforms } },
        { binding: 10, resource: noise.view },
        { binding: 11, resource: noise.sampler },
      ],
    });
  }

  static async create(
    device: GPUDevice,
    noise: TileTexture,
    format: GPUTextureFormat,
  ): Promise<Fog> {
    const module = device.createShaderModule({ label: "fog", code: fogShader });
    const pipeline = (entryPoint: string, target: GPUColorTargetState) =>
      device.createRenderPipelineAsync({
        label: `fog ${entryPoint}`,
        layout: "auto",
        vertex: { module, entryPoint: "vs" },
        fragment: { module, entryPoint, targets: [target] },
      });
    const over = { srcFactor: "one", dstFactor: "one-minus-src-alpha" } as const;
    const [march, lay] = await Promise.all([
      pipeline("march_fs", { format: FORMAT }),
      pipeline("lay_fs", { format, blend: { color: over, alpha: over } }),
    ]);
    return new Fog(device, noise, march, lay);
  }

  /** Lays the fog over `picture`. `write` fills in the uniforms. A view that holds still keeps its fog. */
  render(
    encoder: GPUCommandEncoder,
    picture: { readonly view: GPUTextureView; readonly width: number; readonly height: number },
    write: (d: Float32Array) => void,
  ): void {
    const [width, height] = [picture.width, picture.height].map((n) => Math.ceil(n / COARSE));
    write(this.data);
    const fits = this.texture?.width === width && this.texture.height === height;
    if (!fits) {
      this.texture?.destroy();
      this.texture = this.device.createTexture({
        label: "fog",
        size: { width, height },
        format: FORMAT,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      });
      this.laying = this.device.createBindGroup({
        layout: this.lay.getBindGroupLayout(0),
        entries: [
          { binding: 1, resource: this.texture.createView() },
          { binding: 2, resource: this.between },
        ],
      });
    }
    if (!fits || this.data.some((x, i) => x !== this.drawn[i])) {
      this.drawn.set(this.data);
      this.device.queue.writeBuffer(this.uniforms, 0, this.data);
      this.draw(encoder, this.march, this.marching, this.texture!.createView(), "clear");
    }
    this.draw(encoder, this.lay, this.laying!, picture.view, "load");
  }

  private draw(
    encoder: GPUCommandEncoder,
    pipeline: GPURenderPipeline,
    bound: GPUBindGroup,
    view: GPUTextureView,
    loadOp: GPULoadOp,
  ): void {
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view, loadOp, storeOp: "store" }],
    });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bound);
    pass.draw(3);
    pass.end();
  }

  dispose(): void {
    this.texture?.destroy();
    this.uniforms.destroy();
  }
}
