import { FrameStats, type FrameSummary } from "./frame-stats";

/**
 * Frame-rate overlay: average fps and frame time over half-second windows, with a button
 * that copies the performance data. The copied numbers cover a longer window than the line.
 */
export class FpsOverlay {
  private frames = 0;
  private elapsed = 0;
  private worst = 0;
  private readonly recent = new FrameStats();
  private readonly text = document.createElement("span");

  constructor(el: HTMLElement, onCopy: () => void) {
    const copy = document.createElement("button");
    copy.type = "button";
    copy.textContent = "Copy";
    copy.title = "Copy the performance data, with the view, resolution, GPU and browser";
    copy.setAttribute("aria-label", "Copy performance data");
    copy.addEventListener("click", () => {
      // The keyboard goes back to the view, so Space jumps instead of pressing this again.
      copy.blur();
      onCopy();
    });
    // Before the text, whose width changes: the button must not move under the pointer.
    el.replaceChildren(copy, this.text);
  }

  /** The GPU time of a picture (ms), when it is known. */
  addGpu(ms: number): void {
    this.recent.addGpu(ms);
  }

  /** A frame that took `dt` seconds, `cpu` of them in this page's code. */
  tick(dt: number, cpu: number, share: number, extra = ""): void {
    this.recent.add(dt, cpu, share);
    this.frames++;
    this.elapsed += dt;
    this.worst = Math.max(this.worst, dt);
    if (this.elapsed < 0.5) return;
    const fps = this.frames / this.elapsed;
    const ms = (1000 * this.elapsed) / this.frames;
    this.text.textContent = `${fps.toFixed(0)} fps · ${ms.toFixed(1)} ms (worst ${(1000 * this.worst).toFixed(1)})${extra ? " · " + extra : ""}`;
    this.frames = 0;
    this.elapsed = 0;
    this.worst = 0;
  }

  /** The last few seconds, or less if the view changed since. */
  summary(): FrameSummary | undefined {
    return this.recent.summary();
  }

  /** Starts measuring afresh: what is drawn has changed. */
  restart(): void {
    this.recent.clear();
  }
}
