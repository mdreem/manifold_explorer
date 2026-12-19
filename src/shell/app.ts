import type { Case, CaseEntry, KnobValues } from "./case";
import { FpsOverlay } from "./fps";
import { GpuSurface } from "./gpu";
import { Input } from "./input";
import { KnobPanel } from "./knob-panel";
import { decodeKnobs, encodeHash, readHash } from "./url-state";

interface Running {
  entry: CaseEntry;
  instance: Case;
  values: KnobValues;
  panel: KnobPanel;
}

/** The thin shell: frame loop, case switcher, input, knob panel, URL state, fps overlay. */
export class App {
  private running?: Running;
  private switching = false;
  private last = 0;
  private bench = false;
  private readonly input: Input;
  private readonly fps: FpsOverlay;
  private diagramOn = false;
  private diagramAge = 1;

  constructor(
    private readonly gpu: GpuSurface,
    private readonly cases: readonly CaseEntry[],
    private readonly ui: {
      canvas: HTMLCanvasElement;
      panel: HTMLElement;
      fps: HTMLElement;
      help: HTMLElement;
      diagram: HTMLCanvasElement;
    },
  ) {
    this.input = new Input(ui.canvas);
    this.fps = new FpsOverlay(ui.fps);
  }

  async start(): Promise<void> {
    const params = readHash(location.hash);
    const id = params.get("case") ?? this.cases[0].id;
    await this.switchTo(this.cases.find((c) => c.id === id)?.id ?? this.cases[0].id, params);
    // A pasted or edited link (hash change without reload) switches to the state it describes.
    window.addEventListener("hashchange", () => {
      const p = readHash(location.hash);
      void this.switchTo(p.get("case") ?? this.cases[0].id, p);
    });
    requestAnimationFrame(this.frame);
  }

  private async switchTo(id: string, params?: URLSearchParams): Promise<void> {
    if (this.switching) return;
    this.switching = true;
    try {
      const entry = this.cases.find((c) => c.id === id);
      if (!entry) return;
      if (this.running) {
        this.running.panel.dispose();
        this.running.instance.dispose();
        this.running = undefined;
      }
      const instance = entry.create();
      const values = decodeKnobs(params ?? new URLSearchParams(), instance.knobs);
      await instance.init(this.gpu);
      const caseOptions = Object.fromEntries(this.cases.map((c) => [c.title, c.id]));
      const panel = new KnobPanel(
        this.ui.panel,
        "Manifold Explorer",
        caseOptions,
        id,
        instance.knobs,
        values,
        {
          onCase: (next) => void this.switchTo(next),
          onChange: () => this.writeUrl(),
          onButton: (key) => instance.onButton?.(key),
          onDiagram: instance.diagram ? () => this.toggleDiagram() : undefined,
          onBenchmark: instance.benchmark
            ? () => {
                instance.benchmark?.();
                this.bench = true;
              }
            : undefined,
        },
      );
      this.running = { entry, instance, values, panel };
      this.ui.help.textContent = instance.help;
      this.writeUrl();
    } finally {
      this.switching = false;
    }
  }

  private toggleDiagram(): void {
    this.diagramOn = !this.diagramOn;
    this.diagramAge = 1;
  }

  /** Redraws the diagram inset at about 30 Hz while it is on and the case has one. */
  private drawDiagram(instance: Case, dt: number): void {
    const el = this.ui.diagram;
    const show = this.diagramOn && instance.diagram !== undefined;
    el.hidden = !show;
    if (!show) return;
    this.diagramAge += dt;
    if (this.diagramAge < 1 / 30) return;
    this.diagramAge = 0;
    const dpr = window.devicePixelRatio || 1;
    const w = el.clientWidth,
      h = el.clientHeight;
    if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) {
      el.width = Math.round(w * dpr);
      el.height = Math.round(h * dpr);
    }
    const ctx = el.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    instance.diagram?.({ ctx, width: w, height: h });
  }

  private writeUrl(): void {
    const r = this.running;
    if (!r) return;
    history.replaceState(null, "", encodeHash(r.entry.id, r.instance.knobs, r.values));
  }

  private frame = (now: number): void => {
    const dt = this.last ? Math.min((now - this.last) / 1000, 0.1) : 1 / 60;
    this.last = now;
    const r = this.running;
    const input = this.input.poll(dt);
    if (input.pressed.has("KeyM")) this.toggleDiagram();
    if (r && input.pressed.has("KeyB") && r.instance.benchmark) {
      r.instance.benchmark();
      this.bench = true;
    } else if (input.move.some((v) => v !== 0) || input.look.some((v) => v !== 0)) {
      this.bench = false;
    }
    if (r) {
      const scale = typeof r.values.renderScale === "number" ? r.values.renderScale : 1;
      r.instance.update(dt, input, r.values);
      const target = this.gpu.acquire(scale);
      const encoder = this.gpu.device.createCommandEncoder();
      r.instance.render(encoder, target);
      this.gpu.timer.resolve(encoder);
      this.gpu.device.queue.submit([encoder.finish()]);
      this.gpu.timer.collect();
      this.drawDiagram(r.instance, dt);
      const gpuMs = this.gpu.timer.ms;
      const gpuText = this.gpu.timer.available
        ? `GPU ${Number.isNaN(gpuMs) ? "…" : gpuMs.toFixed(2)} ms`
        : "GPU time n/a";
      this.fps.tick(
        dt,
        `${gpuText} · ${target.width}×${target.height}${this.bench ? " · benchmark view" : ""}`,
      );
    }
    requestAnimationFrame(this.frame);
  };
}
