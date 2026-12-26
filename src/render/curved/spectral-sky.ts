import type { CurvedRenderer, PassDrawer } from "./renderer";
import { curvedSnippets } from "./shaders";
import type { Gpu } from "../../shell/case";
import { resolveIncludes } from "../../shell/wgsl/include";
import type { V3 } from "../../relativity/worldline";
import source from "./wgsl/spectral-sky.wgsl?raw";

export const daySkyShader = resolveIncludes(source, curvedSnippets);

/** Angular radius of the sun (radians). */
const SUN_RADIUS = 0.00465;

/** Draws a daylight sky behind everything, in a renderer with the spectral model of colour. */
export class SkyDrawer implements PassDrawer {
  private readonly pipeline: GPURenderPipeline;
  private readonly uniforms: GPUBuffer;
  private readonly bindGroup: GPUBindGroup;

  constructor(
    private readonly gpu: Gpu,
    renderer: CurvedRenderer,
  ) {
    const device = gpu.device;
    const module = device.createShaderModule({ label: "day sky", code: daySkyShader });
    const layout = device.createBindGroupLayout({
      entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: {} }],
    });
    this.pipeline = device.createRenderPipeline({
      label: "day sky",
      layout: device.createPipelineLayout({ bindGroupLayouts: [renderer.frameLayout, layout] }),
      vertex: { module, entryPoint: "vs", constants: renderer.constants },
      fragment: {
        module,
        entryPoint: "fs",
        constants: renderer.constants,
        targets: [{ format: gpu.format }],
      },
      primitive: { topology: "triangle-list" },
      // At the far plane: only where nothing else has been or will be drawn.
      depthStencil: {
        format: gpu.depthFormat,
        depthWriteEnabled: false,
        depthCompare: "less-equal",
      },
      multisample: { count: gpu.sampleCount },
    });
    this.uniforms = device.createBuffer({
      size: 32,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.bindGroup = device.createBindGroup({
      layout,
      entries: [{ binding: 0, resource: { buffer: this.uniforms } }],
    });
  }

  /** The vertical and the direction of the sun, in camera axes. */
  set(up: V3, sun: V3): void {
    const data = Float32Array.of(...up, 0, ...sun, Math.cos(SUN_RADIUS));
    this.gpu.device.queue.writeBuffer(this.uniforms, 0, data);
  }

  draw(pass: GPURenderPassEncoder): void {
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(1, this.bindGroup);
    pass.draw(3);
  }

  dispose(): void {
    this.uniforms.destroy();
  }
}
