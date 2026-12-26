import { inject } from "vitest";

/**
 * Runs a compute shader without a browser, through Dawn (the WebGPU library inside Chrome) as a
 * Node module, so tests check the WGSL that ships. Needs a Vulkan, Metal or D3D12 driver; a
 * software one will do (on Debian and Ubuntu: apt install mesa-vulkan-drivers).
 */
export const hasGpu = inject("hasGpu");

let device: Promise<GPUDevice> | undefined;
/** Kept: Dawn crashes if the instance is collected while its device is in use. */
let instance: GPU | undefined;

async function openDevice(): Promise<GPUDevice> {
  const { create, globals } = await import("webgpu");
  Object.assign(globalThis, globals);
  instance = create([]);
  const adapter = await instance.requestAdapter();
  if (!adapter) throw new Error("no WebGPU adapter");
  return adapter.requestDevice();
}

/** For what a test has to make itself. */
export const testDevice = (): Promise<GPUDevice> => (device ??= openDevice());

const pipelines = new Map<string, Promise<GPUComputePipeline>>();

/** Compiles a shader once per test file. Its errors throw with their message. */
async function openPipeline(d: GPUDevice, code: string, entryPoint: string) {
  const module = d.createShaderModule({ code });
  const errors = (await module.getCompilationInfo()).messages.filter((m) => m.type === "error");
  if (errors.length)
    throw new Error(errors.map((m) => `WGSL line ${m.lineNum}: ${m.message}`).join("\n"));
  return d.createComputePipelineAsync({ layout: "auto", compute: { module, entryPoint } });
}

export interface Pass {
  code: string;
  entryPoint: string;
  /** What is bound in group 0, by binding. */
  bindings: Record<number, GPUBuffer | GPUSampler | GPUTextureView>;
  workgroups: number;
}

export async function createBuffer(
  content: Float32Array<ArrayBuffer> | number,
  usage: "uniform" | "storage",
): Promise<GPUBuffer> {
  const d = await testDevice();
  const size = typeof content === "number" ? content : content.byteLength;
  const kind = usage === "uniform" ? GPUBufferUsage.UNIFORM : GPUBufferUsage.STORAGE;
  const buffer = d.createBuffer({
    size,
    usage: kind | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
  });
  if (typeof content !== "number") d.queue.writeBuffer(buffer, 0, content);
  return buffer;
}

/** Runs the passes in order and reads `out` back. */
export async function compute(passes: Pass[], out: GPUBuffer): Promise<Float32Array> {
  const d = await testDevice();
  const ready: GPUComputePipeline[] = [];
  for (const p of passes) {
    const key = `${p.entryPoint}\n${p.code}`;
    if (!pipelines.has(key)) pipelines.set(key, openPipeline(d, p.code, p.entryPoint));
    ready.push(await pipelines.get(key)!);
  }
  d.pushErrorScope("validation");
  const encoder = d.createCommandEncoder();
  passes.forEach((p, i) => {
    const pipeline = ready[i];
    const pass = encoder.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(
      0,
      d.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: Object.entries(p.bindings).map(([binding, bound]) => ({
          binding: Number(binding),
          resource: bound instanceof GPUBuffer ? { buffer: bound } : bound,
        })),
      }),
    );
    pass.dispatchWorkgroups(p.workgroups);
    pass.end();
  });
  const staging = d.createBuffer({
    size: out.size,
    usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
  });
  encoder.copyBufferToBuffer(out, 0, staging, 0, out.size);
  d.queue.submit([encoder.finish()]);
  const error = await d.popErrorScope();
  if (error) throw new Error(error.message);
  await staging.mapAsync(GPUMapMode.READ);
  const result = new Float32Array(staging.getMappedRange().slice(0));
  staging.destroy();
  return result;
}

/** Errors the driver finds in a shader, for shaders that only a render pipeline can run. */
export async function shaderErrors(code: string): Promise<string[]> {
  const d = await testDevice();
  const info = await d.createShaderModule({ code }).getCompilationInfo();
  return info.messages
    .filter((m) => m.type === "error")
    .map((m) => `WGSL line ${m.lineNum}: ${m.message}`);
}
