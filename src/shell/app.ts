import { storage } from "./storage";
import type { Case, CaseEntry, Highlight, KnobValues, Tour } from "./case";
import { TourPlayer } from "./tour-player";
import { Gallery } from "./gallery";
import { FpsOverlay } from "./fps";
import { GpuSurface } from "./gpu";
import { loadKeyboardLayout, type Trigger } from "./bindings";
import { Hud } from "./hud";
import { Input, type InputFrame } from "./input";
import { KnobPanel } from "./knob-panel";
import { decodeKnobs, encodeHash, readHash } from "./url-state";

interface Running {
  entry: CaseEntry;
  instance: Case;
  values: KnobValues;
  panel: KnobPanel;
}

const IDLE_INPUT: InputFrame = {
  move: [0, 0, 0],
  look: [0, 0, 0],
  boost: false,
  actions: new Set(),
  pointerLocked: false,
};

const FPS_STORAGE_KEY = "manifold-explorer.showFps";

/** True with `?dev` in the page URL: developer cases are listed and the frame rate shown. */
export function devMode(): boolean {
  return new URLSearchParams(location.search).has("dev");
}

/** The thin shell: frame loop, case switcher, input, knob panel, URL state, fps overlay. */
export class App {
  private running?: Running;
  /**
   * Switch generation: every request to switch takes the next number, and a switch only
   * takes effect if no later request was made while its case was loading ("latest wins").
   */
  private generation = 0;
  /** Knob values of cases left earlier, so coming back to a case keeps its settings. */
  private readonly remembered = new Map<string, KnobValues>();
  private last = 0;
  private bench = false;
  private readonly input: Input;
  private readonly fps: FpsOverlay;
  private readonly hud: Hud;
  private readonly gallery: Gallery;
  private readonly tour: TourPlayer;
  /**
   * Attract mode: until the first input, a slow autopilot drifts through the opening world,
   * so the effect is already visible behind the intro card.
   */
  private attract = false;
  private diagramOn = false;
  /** A camera pose from the link, applied after the case's first update has built its world. */
  private pendingPose?: string;
  private diagramAge = 1;
  private showFps: boolean;
  private frameFailed = false;

  constructor(
    private readonly gpu: GpuSurface,
    private readonly cases: readonly CaseEntry[],
    highlights: readonly Highlight[],
    tours: readonly Tour[],
    private readonly ui: {
      canvas: HTMLCanvasElement;
      panel: HTMLElement;
      fps: HTMLElement;
      legend: HTMLElement;
      about: HTMLElement;
      diagram: HTMLCanvasElement;
      loading: HTMLElement;
      notice: HTMLElement;
      status: HTMLElement;
      gallery: HTMLElement;
      tour: HTMLElement;
    },
  ) {
    this.gallery = new Gallery(
      ui.gallery,
      cases,
      highlights,
      (id, p) => this.openTile(id, p),
      tours,
      (t) => void this.startTour(t),
      (picked) => {
        // Closing the first-visit gallery without picking a new world still introduces the
        // world behind it.
        const r = this.running;
        if (!picked && r)
          this.hud.showAbout(r.entry.id, r.instance.about, false, r.instance.challenges);
      },
    );
    this.tour = new TourPlayer(
      ui.tour,
      (step) => {
        const r = this.running;
        if (!r || !step.knobs) return;
        Object.assign(r.values, step.knobs);
        r.panel.refresh();
        this.writeUrl();
      },
      (finished) => {
        if (!finished) this.notify("You have the controls.", 3);
      },
    );
    ui.diagram.addEventListener("click", () => ui.diagram.classList.toggle("large"));
    this.input = new Input(ui.canvas);
    this.hud = new Hud(ui, () => this.input.requestLock());
    void loadKeyboardLayout().then((ok) => ok && this.hud.refreshLabels());
    this.fps = new FpsOverlay(ui.fps);
    this.showFps = devMode() || storage.get(FPS_STORAGE_KEY) === "1";
    ui.fps.hidden = !this.showFps;
  }

  async start(): Promise<void> {
    const params = readHash(location.hash);
    const firstVisit = Gallery.firstVisit() && !params.has("case");
    // The world drifts by itself only for a first-time visitor, until they touch anything.
    this.attract = firstVisit && !params.has("at");
    await this.switchTo(this.resolveId(params.get("case")), params, { skipAbout: firstVisit });
    if (Input.touchFirst) {
      this.notify(
        "Touch: drag on the left half to move, on the right half to look; ▲ ▼ go up and down. " +
          "A keyboard and mouse work best.",
        9,
      );
    }
    // A first-time visitor without a link starts at the gallery, over the default world.
    if (firstVisit && this.running) this.gallery.open(this.running.entry.id, devMode());
    // A pasted or edited link (hash change without reload) switches to the state it describes;
    // a link to the case already running only changes its knobs.
    window.addEventListener("hashchange", () => {
      const p = readHash(location.hash);
      const id = this.resolveId(p.get("case"));
      const r = this.running;
      this.attract = false;
      if (r && r.entry.id === id) {
        Object.assign(r.values, decodeKnobs(p, r.instance.knobs));
        r.panel.refresh();
        const map = p.get("map");
        if (map) this.diagramOn = map === "1";
        this.pendingPose = p.get("at") ?? undefined;
        this.writeUrl(false, this.pendingPose);
      } else void this.switchTo(id, p);
    });
    requestAnimationFrame(this.frame);
  }

  private resolveId(id: string | null): string {
    return this.cases.find((c) => c.id === id)?.id ?? this.cases[0].id;
  }

  /**
   * Builds the new case while the old one keeps running, then swaps them. If a later switch
   * was requested meanwhile, this one is dropped; if the new case fails, the old one stays.
   */
  private async startTour(t: Tour): Promise<void> {
    this.attract = false;
    this.tour.stop(true);
    await this.switchTo(t.caseId, new URLSearchParams(t.params ?? {}), {
      push: true,
      skipAbout: true,
      applyPresets: true,
      fromTour: true,
    });
    const r = this.running;
    if (!r || r.entry.id !== t.caseId) return;
    // Start from the world's own starting point, whatever the viewer did there before.
    if (hasReset(r.instance)) r.instance.onButton?.("reset");
    this.hud.closeAbout();
    this.tour.start(t);
  }

  /** Opens a gallery tile: its world with the tile's knobs and the presets they imply. */
  private openTile(id: string, tileParams: Record<string, string>): void {
    this.attract = false;
    const r = this.running;
    if (r && r.entry.id === id && Object.keys(tileParams).length === 0) return;
    void this.switchTo(id, new URLSearchParams(tileParams), { push: true, applyPresets: true });
  }

  private async switchTo(
    id: string,
    params?: URLSearchParams,
    opts: SwitchOptions = {},
  ): Promise<void> {
    const { push = false, skipAbout = false, applyPresets = false, fromTour = false } = opts;
    const entry = this.cases.find((c) => c.id === id);
    if (!entry) return;
    // Any switch the tour did not ask for ends the tour.
    if (!fromTour) this.tour.stop(true);
    const gen = ++this.generation;
    this.showLoading(`Loading ${entry.title}…`);
    let instance: Case | undefined;
    try {
      instance = await entry.create();
      const values = params
        ? decodeKnobs(params, instance.knobs)
        : { ...decodeKnobs(new URLSearchParams(), instance.knobs), ...this.remembered.get(id) };
      if (applyPresets && params) {
        // As if the tile's choices were picked in the panel: their presets apply, then the
        // tile's own values win.
        const explicit = decodeKnobs(params, instance.knobs);
        for (const k of instance.knobs) {
          if (k.kind === "select" && k.presets && params.has(k.key)) {
            Object.assign(values, k.presets[values[k.key] as string] ?? {});
          }
        }
        for (const key of params.keys()) if (key in explicit) values[key] = explicit[key];
      }
      await instance.init(this.gpu);
      if (gen !== this.generation) {
        instance.dispose();
        return;
      }
      // Build the world now, behind the loading veil, rather than in the first visible frame:
      // let the veil paint, then run one update with no input.
      await new Promise((r) => requestAnimationFrame(r));
      instance.update(0, IDLE_INPUT, values);
      if (gen !== this.generation) {
        instance.dispose();
        return;
      }
      const old = this.running;
      if (old) {
        this.remembered.set(old.entry.id, { ...old.values });
        old.panel.dispose();
        old.instance.dispose();
        this.running = undefined;
      }
      if (this.bench && !this.showFps) this.ui.fps.hidden = true;
      this.bench = false;
      const panel = this.buildPanel(entry, instance, values);
      this.running = { entry, instance, values, panel };
      const map = params?.get("map");
      this.diagramOn = map ? map === "1" : (instance.mapOnStart ?? false);
      this.diagramAge = 1;
      this.pendingPose = params?.get("at") ?? undefined;
      this.hud.setStatus("");
      this.writeUrl(push);
      this.showLoading();
      if (!skipAbout) this.hud.showAbout(entry.id, instance.about, false, instance.challenges);
      this.ui.canvas.setAttribute("aria-label", `3D view: ${instance.about.title}`);
      document.title = `${entry.title} · Manifold Explorer`;
    } catch (e) {
      instance?.dispose();
      if (gen !== this.generation) return;
      this.showLoading();
      const why = e instanceof Error ? e.message : String(e);
      if (this.running) {
        this.notify(`Could not open ${entry.title}: ${why}`);
        // Put the dropdown back on the case that is still running.
        const r = this.running;
        r.panel.dispose();
        r.panel = this.buildPanel(r.entry, r.instance, r.values);
        this.writeUrl();
      } else throw e;
    }
  }

  private buildPanel(entry: CaseEntry, instance: Case, values: KnobValues): KnobPanel {
    const dev = devMode();
    const listed = this.cases.filter((c) => !c.dev || dev || c.id === entry.id);
    const caseOptions = Object.fromEntries(listed.map((c) => [c.title, c.id]));
    return new KnobPanel(
      this.ui.panel,
      "Manifold Explorer",
      caseOptions,
      entry.id,
      instance.knobs,
      values,
      {
        onCase: (next) => {
          this.attract = false;
          void this.switchTo(next, undefined, { push: true });
        },
        onChange: () => {
          this.attract = false;
          this.writeUrl();
        },
        onButton: (key) => {
          this.attract = false;
          if (key === "reset") this.tour.stop();
          instance.onButton?.(key);
        },
        onAbout: () => this.hud.showAbout(entry.id, instance.about, true, instance.challenges),
        onCopyLink: () => this.copyLink(),
        onGallery: () => this.gallery.open(entry.id, devMode()),
        onDiagram: instance.diagram ? () => this.toggleDiagram() : undefined,
        onBenchmark: instance.benchmark ? () => this.startBenchmark(instance) : undefined,
        onFps: (on) => {
          this.showFps = on;
          this.ui.fps.hidden = !on;
          storage.set(FPS_STORAGE_KEY, on ? "1" : "0");
        },
        showFps: this.showFps,
        collapsed: window.innerWidth < 700,
      },
    );
  }

  private startBenchmark(instance: Case): void {
    instance.benchmark?.();
    this.bench = true;
    // The benchmark is about numbers: show them.
    this.ui.fps.hidden = false;
  }

  private showLoading(text?: string): void {
    this.ui.loading.textContent = text ?? "";
    this.ui.loading.hidden = text === undefined;
  }

  notify(text: string, seconds = 6): void {
    this.hud.notify(text, seconds);
  }

  private toggleDiagram(): void {
    this.diagramOn = !this.diagramOn;
    this.diagramAge = 1;
    this.writeUrl();
  }

  /** Puts the current view (knobs, map and camera pose) in the URL and on the clipboard. */
  private copyLink(): void {
    const r = this.running;
    if (!r) return;
    const pose = r.instance.getPose?.();
    this.writeUrl(false, pose);
    const done = pose ? "Link to this view copied" : "Link to these settings copied";
    const fallback = (): void => this.notify("Copy the address bar: it now links to this view.", 4);
    // No clipboard API outside secure contexts (plain http on a LAN address).
    if (!navigator.clipboard) return fallback();
    navigator.clipboard.writeText(location.href).then(() => this.notify(done, 3), fallback);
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

  /**
   * Writes the case, its knobs and the map state to the URL. A new world is a new history
   * entry (Back returns to the previous one); knob changes replace the current entry.
   */
  private writeUrl(push = false, pose?: string): void {
    const r = this.running;
    if (!r) return;
    const extra: Record<string, string> = {};
    if (this.diagramOn !== (r.instance.mapOnStart ?? false)) extra.map = this.diagramOn ? "1" : "0";
    if (pose) extra.at = pose;
    const hash = encodeHash(r.entry.id, r.instance.knobs, r.values, extra);
    if (push) history.pushState(null, "", hash);
    else history.replaceState(null, "", hash);
  }

  private frame = (now: number): void => {
    // Schedule the next frame first, so one bad frame does not stop the app for good.
    requestAnimationFrame(this.frame);
    try {
      this.step(now);
    } catch (e) {
      console.error(e);
      if (!this.frameFailed) {
        this.frameFailed = true;
        this.notify(
          `Something went wrong drawing this world: ${e instanceof Error ? e.message : e}`,
          8,
        );
      }
    }
  };

  private step(now: number): void {
    const dt = this.last ? Math.min((now - this.last) / 1000, 0.1) : 1 / 60;
    this.last = now;
    const r = this.running;
    let input = this.input.poll(dt);
    // While the gallery is open it owns the keyboard: only G (close it) gets through, and
    // the world stands still. While the About card is open, moving closes it, and only
    // the card and gallery keys act.
    if (this.gallery.isOpen) {
      input = {
        ...input,
        move: [0, 0, 0],
        look: [0, 0, 0],
        actions: keep(input.actions, ["gallery"]),
      };
    } else if (this.hud.aboutOpen) {
      input = { ...input, actions: keep(input.actions, ["about", "gallery", "hideHelp"]) };
    }
    const act = input.actions;
    if (this.tour.active && (act.has("reset") || act.has("benchmark") || act.has("gallery"))) {
      this.tour.stop();
    }
    const userMoved = input.move.some((v) => v !== 0);
    const userActive = userMoved || input.look.some((v) => v !== 0) || act.size > 0;
    if (userActive || input.pointerLocked) this.attract = false;
    if (this.tour.active && (input.move.some((v) => v !== 0) || input.look.some((v) => v !== 0))) {
      this.tour.stop();
    }
    if (this.tour.active) {
      input = { ...input, ...this.tour.tick(dt) };
    } else if (this.attract && r) {
      const walk = r.instance.controls().mode === "walk";
      input = {
        ...input,
        move: [0, 0, walk ? 0.5 : 0.25],
        look: [(walk ? 0.08 : 0.05) * dt, 0, 0],
      };
    }
    if (act.has("map")) {
      if (r?.instance.diagram) this.toggleDiagram();
      else if (r) this.notify("This world has no map.", 3);
    }
    if (act.has("hideHelp")) this.hud.toggleHidden();
    if (r && act.has("about")) {
      if (this.hud.aboutOpen) this.hud.closeAbout(r.entry.id);
      else this.hud.showAbout(r.entry.id, r.instance.about, true, r.instance.challenges);
    }
    if (r && act.has("reset") && hasReset(r.instance)) r.instance.onButton?.("reset");
    if (act.has("copyLink")) this.copyLink();
    if (r && act.has("gallery")) {
      if (this.gallery.isOpen) this.gallery.close();
      else this.gallery.open(r.entry.id, devMode());
    }
    // Only the viewer's own movement closes the card, not the attract-mode autopilot.
    if (this.hud.aboutOpen && userMoved) this.hud.closeAbout(r?.entry.id);
    if (r && act.has("benchmark") && r.instance.benchmark) {
      this.startBenchmark(r.instance);
    } else if (input.move.some((v) => v !== 0) || input.look.some((v) => v !== 0)) {
      if (this.bench && !this.showFps) this.ui.fps.hidden = true;
      this.bench = false;
    }
    if (r) {
      const scale = typeof r.values.renderScale === "number" ? r.values.renderScale : 1;
      r.instance.update(dt, input, r.values);
      if (this.pendingPose !== undefined) {
        const ok = r.instance.setPose?.(this.pendingPose) ?? false;
        if (!ok) this.notify("The view in this link could not be restored; starting fresh.", 4);
        this.pendingPose = undefined;
      }
      for (const e of r.instance.events?.() ?? []) this.notify(e, 5);
      // Achievements count only when the viewer is flying, not the tour or attract autopilot.
      const autopilot = this.tour.active || this.attract;
      for (const id of autopilot ? [] : (r.instance.achieved?.() ?? [])) {
        const c = r.instance.challenges?.find((x) => x.id === id);
        if (c && this.hud.complete(r.entry.id, id)) this.notify(`Challenge complete: ${c.text}`, 6);
      }
      this.hud.setStatus(r.instance.status?.() ?? "");
      this.hud.update(
        dt,
        r.instance.controls(),
        { map: r.instance.diagram !== undefined, reset: hasReset(r.instance) },
        input.pointerLocked,
      );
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
  }
}

interface SwitchOptions {
  /** New history entry (Back returns to the previous world). */
  push?: boolean;
  /** Do not show the About card. */
  skipAbout?: boolean;
  /** Apply the presets implied by the params' select values, as if picked in the panel. */
  applyPresets?: boolean;
  /** The switch is the tour's own; do not end the tour. */
  fromTour?: boolean;
}

function keep(actions: ReadonlySet<Trigger>, allowed: readonly Trigger[]): Set<Trigger> {
  return new Set([...actions].filter((a) => allowed.includes(a)));
}

function hasReset(c: Case): boolean {
  return c.knobs.some((k) => k.kind === "button" && k.key === "reset");
}
