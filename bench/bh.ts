// Offline benchmark for the black-hole ray tracer: renders the case's benchmark view with a
// given shader text and knobs into an offscreen texture, times it, and reads the pixels back.
// Driven by bench/hill.mjs through Playwright; not part of the app build.
import { BlackHoleCase } from "../src/cases/black-hole/bh-case";
import { kerrShader } from "../src/bh/shaders";
import { lightSnippets } from "../src/render/light";
import { resolveIncludes } from "../src/shell/wgsl/include";
import type { KnobValues } from "../src/shell/case";

interface Job {
  shader?: string;
  knobs?: KnobValues;
  width: number;
  height: number;
  frames: number;
  /** Hover this far (M) towards the hole from the benchmark view. */
  forward?: number;
  /** A ship pose as in the app's links (the part after `at=p1_`), instead of the benchmark view. */
  pose?: string;
}

const FORMAT: GPUTextureFormat = "rgba8unorm";

async function device(): Promise<GPUDevice> {
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) throw new Error("no adapter");
  const f: GPUFeatureName[] = adapter.features.has("timestamp-query") ? ["timestamp-query"] : [];
  return adapter.requestDevice({ requiredFeatures: f });
}
const devP = device();

function defaults(c: BlackHoleCase): KnobValues {
  const k: KnobValues = {};
  for (const d of c.knobs) if ("default" in d) k[d.key] = d.default as never;
  return k;
}

async function run(job: Job) {
  const dev = await devP;
  const gpu = {
    device: dev,
    format: FORMAT,
    sampleCount: 4,
    depthFormat: "depth32float" as GPUTextureFormat,
  };
  const c = new BlackHoleCase();
  dev.pushErrorScope("validation");
  await c.init({ gpu, settings: { reduceMotion: false } });
  if (job.shader !== undefined && job.shader !== kerrShader) {
    // Swap in the variant: both specialisations, like the case's own init().
    const module = dev.createShaderModule({ code: resolveIncludes(job.shader, lightSnippets) });
    const info = await module.getCompilationInfo();
    const errs = info.messages.filter((m) => m.type === "error");
    if (errs.length) throw new Error(errs.map((m) => `${m.lineNum}: ${m.message}`).join("\n"));
    const priv = c as unknown as Record<string, GPUBuffer | GPURenderPipeline | GPUBindGroup>;
    const bufs = [priv.uniforms, priv.lutBuffer, priv.discBuffer] as GPUBuffer[];
    for (const a0 of [false, true]) {
      const pipeline = await dev.createRenderPipelineAsync({
        layout: "auto",
        vertex: { module, entryPoint: "vs" },
        fragment: {
          module,
          entryPoint: "fs",
          targets: [{ format: FORMAT }],
          constants: { SCHWARZSCHILD: a0 ? 1 : 0 },
        },
        primitive: { topology: "triangle-list" },
      });
      const bindGroup = dev.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: bufs.map((buffer, i) => ({ binding: i, resource: { buffer } })),
      });
      priv[a0 ? "pipelineA0" : "pipeline"] = pipeline;
      priv[a0 ? "bindGroupA0" : "bindGroup"] = bindGroup;
    }
  }
  const k = { ...defaults(c), ...(job.knobs ?? {}) };
  c.update(
    0,
    {
      move: [0, 0, 0],
      look: [0, 0, 0],
      boost: false,
      actions: new Set(),
      pointerLocked: false,
    } as never,
    k,
  );
  c.benchmark();
  const fwd = job.forward ?? 0;
  c.update(
    fwd * 2,
    {
      move: [0, 0, fwd ? 1 : 0],
      look: [0, 0, 0],
      boost: false,
      actions: new Set(),
      pointerLocked: false,
    } as never,
    k,
  );
  if (job.pose !== undefined && !c.setPose(job.pose)) throw new Error("pose refused");
  const size = { width: job.width, height: job.height };
  const out = dev.createTexture({
    size,
    format: FORMAT,
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
  });
  const ms = dev.createTexture({
    size,
    format: FORMAT,
    sampleCount: 4,
    usage: GPUTextureUsage.RENDER_ATTACHMENT,
  });
  const depth = dev.createTexture({
    size,
    format: "depth32float",
    sampleCount: 4,
    usage: GPUTextureUsage.RENDER_ATTACHMENT,
  });
  const qs = dev.features.has("timestamp-query")
    ? dev.createQuerySet({ type: "timestamp", count: 2 })
    : undefined;
  const qb = dev.createBuffer({
    size: 16,
    usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC,
  });
  const qr = dev.createBuffer({
    size: 16,
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
  });
  const times: number[] = [];
  const gpuTimes: number[] = [];
  for (let f = 0; f < job.frames; f++) {
    const enc = dev.createCommandEncoder();
    c.render(enc, {
      colorView: ms.createView(),
      resolveView: out.createView(),
      depthView: depth.createView(),
      width: job.width,
      height: job.height,
      timestampWrites: qs
        ? { querySet: qs, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 }
        : undefined,
    });
    if (qs) {
      enc.resolveQuerySet(qs, 0, 2, qb, 0);
      enc.copyBufferToBuffer(qb, 0, qr, 0, 16);
    }
    const t0 = performance.now();
    dev.queue.submit([enc.finish()]);
    await dev.queue.onSubmittedWorkDone();
    times.push(performance.now() - t0);
    if (qs) {
      await qr.mapAsync(GPUMapMode.READ);
      const t = new BigUint64Array(qr.getMappedRange());
      gpuTimes.push(Number(t[1] - t[0]) / 1e6);
      qr.unmap();
    }
  }
  const bpr = Math.ceil((job.width * 4) / 256) * 256;
  const rb = dev.createBuffer({
    size: bpr * job.height,
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
  });
  const enc = dev.createCommandEncoder();
  enc.copyTextureToBuffer({ texture: out }, { buffer: rb, bytesPerRow: bpr }, size);
  dev.queue.submit([enc.finish()]);
  await rb.mapAsync(GPUMapMode.READ);
  const src = new Uint8Array(rb.getMappedRange());
  const px = new Uint8Array(job.width * job.height * 4);
  for (let y = 0; y < job.height; y++)
    px.set(src.subarray(y * bpr, y * bpr + job.width * 4), y * job.width * 4);
  rb.unmap();
  const err = await dev.popErrorScope();
  if (err) throw new Error(err.message);
  // The case flips nothing: ndc y up maps to row 0 at the top, as on screen.
  let bin = "";
  for (let i = 0; i < px.length; i += 0x8000)
    bin += String.fromCharCode(...px.subarray(i, i + 0x8000));
  c.dispose();
  for (const t of [out, ms, depth]) t.destroy();
  return { wall: times, gpu: gpuTimes, pixels: btoa(bin) };
}

(window as unknown as Record<string, unknown>).runBench = run;
(window as unknown as Record<string, unknown>).baseShader = kerrShader;
(window as unknown as Record<string, unknown>).benchReady = true;
