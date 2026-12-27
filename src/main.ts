import { cases } from "./cases";
import { tours } from "./cases/tours";
import { views } from "./cases/views";
import { App } from "./shell/app";
import { GpuSurface, NoWebGpuError } from "./shell/gpu";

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
      if (info.reason !== "destroyed") {
        app.stop();
        showError(
          "The graphics card stopped responding",
          `The browser reported: ${info.message || "device lost"}. This can happen after a driver ` +
            "update, when the computer sleeps, or when a frame takes too long. Reloading usually helps.",
          true,
        );
      }
    });
    const app = new App(gpu, cases, views, tours, {
      canvas,
      panel: byId("panel"),
      fps: byId("fps"),
      legend: byId("legend"),
      about: byId("about"),
      diagram: byId("diagram") as HTMLCanvasElement,
      loading: byId("loading"),
      notice: byId("notice"),
      status: byId("status"),
      speed: byId("speed"),
      objective: byId("objective"),
      gallery: byId("gallery"),
      tour: byId("tour"),
      commands: byId("commands"),
      panes: byId("panes"),
    });
    await app.start();
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (e instanceof NoWebGpuError) showError("WebGPU is not available", message, false, true);
    else showError("Something went wrong", message, true);
    throw e;
  }
}

function showError(title: string, message: string, reload: boolean, browsers = false): void {
  const el = byId("error");
  el.replaceChildren();
  byId("loading").hidden = true;
  // The view holds the mouse, and what is to be clicked now is here.
  if (document.pointerLockElement) document.exitPointerLock();
  const box = document.createElement("div");
  box.className = "error-box";
  const h = document.createElement("h1");
  h.textContent = title;
  const p1 = document.createElement("p");
  p1.textContent = message;
  box.append(h, p1);
  if (reload) {
    const b = document.createElement("button");
    b.textContent = "Reload";
    b.addEventListener("click", () => location.reload());
    box.append(b);
  }
  if (browsers) box.append(browserNote());
  el.append(box);
  el.hidden = false;
  box.querySelector("button")?.focus();
}

function browserNote(): HTMLElement {
  const p2 = document.createElement("p");
  p2.innerHTML =
    "Manifold Explorer renders with WebGPU. It runs in current Chrome and Edge (Windows, macOS, " +
    "ChromeOS, Android 12+), Safari 26+ and Firefox 141+ on Windows. Firefox on Linux and many " +
    "older Android devices do not support it yet. " +
    '<a href="https://caniuse.com/webgpu" target="_blank" rel="noopener">Browser support table</a>.';
  return p2;
}

void main();
