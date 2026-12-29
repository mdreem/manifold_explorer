import type { Case, CaseContext, CaseEntry, RenderTarget } from "./case";
import { RENDER_SCALE_KEY } from "./case";
import { CaseHost, type Running } from "./case-host";
import { Compositor, OffscreenTarget } from "./compositor";
import type { GpuSurface } from "./gpu";
import { PaneLabels } from "./pane-labels";
import { splitRects } from "./split";

/** A world's render-resolution scale knob (Quality folder), 1 when it has none. */
export function renderScale(r: Running): number {
  const v = r.values[RENDER_SCALE_KEY];
  return typeof v === "number" ? v : 1;
}

/** The second pane has no speed box, so its tag carries the number after the status. */
const paneStatus = (c: Case): string =>
  [c.status?.(), c.speed?.()?.value].filter(Boolean).join(" · ");

/**
 * The worlds on screen: one, or two side by side. The panel sets the first (left or top); the
 * second is there only while comparing. Each has a `CaseHost`, which loads and swaps its world.
 */
export class Panes {
  private hosts: readonly [CaseHost, CaseHost];
  /** Split screen: each pane draws offscreen, the compositor puts them on the canvas. */
  private readonly targets: readonly [OffscreenTarget, OffscreenTarget];
  private compositor?: Compositor;
  private readonly labels: PaneLabels;

  constructor(
    private readonly gpu: GpuSurface,
    settings: CaseContext["settings"],
    private readonly canvas: HTMLCanvasElement,
    labels: HTMLElement,
    actions: { swap: () => void; close: () => void },
  ) {
    const nextFrame = (): Promise<unknown> => new Promise((r) => requestAnimationFrame(r));
    this.hosts = [
      new CaseHost({ gpu, settings }, nextFrame),
      new CaseHost({ gpu, settings }, nextFrame),
    ];
    this.targets = [new OffscreenTarget(gpu), new OffscreenTarget(gpu)];
    this.labels = new PaneLabels(labels, actions);
  }

  get first(): CaseHost {
    return this.hosts[0];
  }

  get second(): CaseHost {
    return this.hosts[1];
  }

  get comparing(): boolean {
    return this.second.running !== undefined;
  }

  /** The world that is loading, if any. */
  get loading(): CaseEntry | undefined {
    for (const { state } of this.hosts) if (state.kind === "loading") return state.entry;
    return undefined;
  }

  /** The two change places. False if there is only one, or not yet. */
  swap(): boolean {
    // A world still loading must arrive in the pane that it was opened for.
    if (!this.comparing || this.loading) return false;
    this.hosts = [this.second, this.first];
    return true;
  }

  /** Back to one world, also when the second is still loading. False if there was no second. */
  closeSecond(): boolean {
    if (this.second.state.kind === "idle") return false;
    this.second.unload();
    for (const t of this.targets) t.dispose();
    this.labels.hide();
    return true;
  }

  /** Draws `first`, and the second world if there is one. Returns the first one's target. */
  render(encoder: GPUCommandEncoder, first: Running): RenderTarget {
    const second = this.second.running;
    if (second) return this.renderSplit(encoder, [first, second]);
    const target = this.gpu.acquire(renderScale(first));
    first.instance.render(encoder, target);
    return target;
  }

  /**
   * Split screen: each world draws into its own offscreen target at its own render scale, as
   * if it had the screen to itself; the compositor then puts the pictures side by side (rows
   * on a tall screen).
   */
  private renderSplit(encoder: GPUCommandEncoder, worlds: readonly Running[]): RenderTarget {
    const canvas = this.gpu.acquireCanvas();
    const cssToPx = canvas.width / Math.max(1, this.canvas.clientWidth);
    const rects = splitRects(canvas.width, canvas.height, worlds.length, Math.round(2 * cssToPx));
    let first: RenderTarget | undefined;
    worlds.forEach((p, i) => {
      const s = renderScale(p);
      const [, , w, h] = rects[i];
      const t = this.targets[i].target(w * s, h * s, i === 0 ? this.gpu.timer.writes() : undefined);
      p.instance.render(encoder, t);
      first ??= t;
    });
    this.compositor ??= new Compositor(this.gpu);
    this.compositor.draw(
      encoder,
      canvas.view,
      worlds.map((_, i) => ({ texture: this.targets[i].texture!, rect: rects[i] })),
    );
    this.labels.update(
      worlds.map((p, i) => ({
        title: p.entry.title,
        status: i === 0 ? "" : paneStatus(p.instance),
        rect: rects[i].map((v) => v / cssToPx) as unknown as [number, number, number, number],
      })),
    );
    return first!;
  }
}
