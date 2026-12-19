import { cases } from "./cases";
import { App } from "./shell/app";
import { GpuSurface } from "./shell/gpu";

function byId(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing`);
  return el;
}

async function main(): Promise<void> {
  const canvas = byId("view") as HTMLCanvasElement;
  try {
    const gpu = await GpuSurface.create(canvas);
    gpu.device.lost.then((info) => {
      if (info.reason !== "destroyed") showError(`The GPU device was lost: ${info.message}`);
    });
    await new App(gpu, cases, {
      canvas,
      panel: byId("panel"),
      fps: byId("fps"),
      help: byId("help"),
      diagram: byId("diagram") as HTMLCanvasElement,
    }).start();
  } catch (e) {
    showError(e instanceof Error ? e.message : String(e));
    throw e;
  }
}

function showError(message: string): void {
  const el = byId("error");
  el.replaceChildren();
  const box = document.createElement("div");
  box.className = "error-box";
  const h = document.createElement("h1");
  h.textContent = "WebGPU is not available";
  const p1 = document.createElement("p");
  p1.textContent = message;
  const p2 = document.createElement("p");
  p2.innerHTML =
    "Manifold Explorer renders with WebGPU. It runs in current Chrome and Edge (Windows, macOS, " +
    "ChromeOS, Android 12+), Safari 26+ and Firefox 141+ on Windows. Firefox on Linux and many " +
    "older Android devices do not support it yet. " +
    '<a href="https://caniuse.com/webgpu" target="_blank" rel="noopener">Browser support table</a>.';
  box.append(h, p1, p2);
  el.append(box);
  el.hidden = false;
}

void main();
