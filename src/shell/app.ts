import type { Case, CaseEntry, KnobValues, RenderTarget, StartView, Tour } from "./case";
import { isBenchmarkable, isMapped, isPosable, isResettable, RENDER_SCALE_KEY } from "./case";
import { arbitrate } from "./arbitrate";
import { loadKeyboardLayout, type Trigger } from "./bindings";
import { CaseHost, IDLE_INPUT, type Running } from "./case-host";
import { CommandBar } from "./command-bar";
import { Compositor, OffscreenTarget } from "./compositor";
import { FpsOverlay } from "./fps";
import { Gallery } from "./gallery";
import { GpuSurface } from "./gpu";
import { Hud } from "./hud";
import { Input } from "./input";
import { KnobPanel } from "./knob-panel";
import { PaneLabels } from "./pane-labels";
import { perfReport } from "./perf-report";
import { prefs } from "./prefs";
import { settings } from "./settings";
import { splitRects } from "./split";
import { TourPlayer } from "./tour-player";
import { UrlWriter } from "./url-writer";
import {
  decodeKnobs,
  decodeKnobsWithPresets,
  decodePose,
  encodePose,
  hashFor,
  readHash,
} from "./url-state";

/** True with `?dev` in the page URL: developer cases are listed and the frame rate shown. */
export function devMode(): boolean {
  return new URLSearchParams(location.search).has("dev");
}

/** A world's render-resolution scale knob (Quality folder), 1 when it has none. */
function renderScale(r: Running): number {
  const v = r.values[RENDER_SCALE_KEY];
  return typeof v === "number" ? v : 1;
}

/** The second pane has no speed box, so its tag carries the number after the status. */
const paneStatus = (c: Case): string =>
  [c.status?.(), c.speed?.()?.value].filter(Boolean).join(" · ");

/** Phone-sized screens: the map opens as a sheet, only on request. */
const narrow = (): boolean => window.innerWidth < 700;

/** Whether a world opens with its map: as the case asks, except on phones. */
const mapDefault = (c: Case): boolean => isMapped(c) && (c.mapOnStart ?? false) && !narrow();

/** Why a world is opened; decides history, the intro card, presets and the tour. */
type Intent =
  /** The page opened (or a pasted link): the URL already describes the state. */
  | "boot"
  /** A gallery tile or starting view: its knobs plus the presets they imply. */
  | "tile"
  /** A link pasted while the app runs. */
  | "link"
  /** A tour opening its world. */
  | "tour";

interface IntentRules {
  readonly push: boolean;
  readonly about: boolean;
  readonly presets: boolean;
  readonly keepsTour: boolean;
  /**
   * The second pane of a comparison: "follow" the link (open it if the link has `vs`, else
   * close it), "keep" it, or "close" it.
   */
  readonly compare: "follow" | "keep" | "close";
}

const INTENTS: Record<Intent, IntentRules> = {
  boot: { push: false, about: true, presets: false, keepsTour: false, compare: "follow" },
  tile: { push: true, about: true, presets: true, keepsTour: false, compare: "keep" },
  link: { push: false, about: true, presets: false, keepsTour: false, compare: "follow" },
  tour: { push: true, about: false, presets: true, keepsTour: true, compare: "close" },
};

/**
 * The shell's coordinator: wires the frame loop to the case host, the overlays (gallery,
 * intro card, tour, legend), the knob panel and the URL. Loading lives in `CaseHost`, input
 * arbitration in `arbitrate`, links in `url-state`; this class only connects them.
 */
export class App {
  /** The world the panel sets (the left or top pane when comparing). */
  private host: CaseHost;
  /** The second world of a side-by-side comparison; idle when there is none. */
  private other: CaseHost;
  /** Split screen: each pane draws offscreen, the compositor puts them on the canvas. */
  private readonly paneTargets: [OffscreenTarget, OffscreenTarget];
  private compositor?: Compositor;
  private readonly paneLabels: PaneLabels;
  private panel?: KnobPanel;
  private last = 0;
  private bench = false;
  private readonly input: Input;
  private readonly url = new UrlWriter();
  private readonly fps: FpsOverlay;
  private readonly hud: Hud;
  private readonly gallery: Gallery;
  private readonly tour: TourPlayer;
  private readonly commandBar: CommandBar;
  /**
   * Attract mode: on a first visit, until the first input, a slow autopilot drifts through
   * the opening world, so the effect is already visible behind the intro card.
   */
  private attract = false;
  private diagramOn = false;
  /** The link to the viewer's own view before the current tour, for "Back to where I was". */
  private beforeTour?: string;
  private diagramAge = 1;
  private showFps: boolean;
  /** Size of the last frame's picture (the first pane's when comparing). */
  private drawn?: { readonly width: number; readonly height: number };
  private frameFailed = false;
  private stopped = false;
  /** What each one-shot key does (Command table). */
  private readonly commands: Partial<Record<Trigger, (r: Running) => void>>;

  constructor(
    private readonly gpu: GpuSurface,
    private readonly cases: readonly CaseEntry[],
    private readonly views: readonly StartView[],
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
      speed: HTMLElement;
      objective: HTMLElement;
      gallery: HTMLElement;
      tour: HTMLElement;
      commands: HTMLElement;
      panes: HTMLElement;
    },
  ) {
    const nextFrame = (): Promise<unknown> => new Promise((r) => requestAnimationFrame(r));
    this.host = new CaseHost({ gpu, settings }, nextFrame);
    this.other = new CaseHost({ gpu, settings }, nextFrame);
    this.paneTargets = [new OffscreenTarget(gpu), new OffscreenTarget(gpu)];
    this.paneLabels = new PaneLabels(ui.panes, {
      swap: () => this.swapPanes(),
      close: () => this.closeCompare(),
    });
    this.gallery = new Gallery(
      ui.gallery,
      cases,
      views,
      (id, p) => this.openTile(id, p),
      tours,
      (t) => void this.startTour(t),
      (picked) => {
        // Closing the first-visit gallery without picking a new world still introduces the
        // world behind it.
        const r = this.running;
        if (!picked && r) this.showAbout(r, false);
      },
    );
    this.tour = new TourPlayer(ui.tour, {
      place: () => {
        const r = this.running;
        const pose = r && isPosable(r.instance) ? r.instance.getPose() : undefined;
        return { values: { ...r?.values }, pose };
      },
      goTo: ({ values, pose }) => {
        const r = this.running;
        if (!r) return;
        this.setKnobs(r, values);
        if (pose !== undefined && isPosable(r.instance)) r.instance.setPose(pose);
        this.panel?.refresh();
      },
      setKnobs: (values) => {
        const r = this.running;
        if (!r) return;
        Object.assign(r.values, values);
        this.panel?.refresh();
        this.writeUrlSoon();
      },
      current: (key) => this.running?.values[key],
      onEnd: (finished) => {
        if (!finished) this.notify("You have the controls.", 3);
      },
      endCard: (t) => {
        const r = this.running;
        const open = r?.entry.challenges?.find((c) => !prefs.done(r.entry.id, c.id).get());
        const next = tours[(tours.indexOf(t) + 1) % tours.length];
        return {
          challenge: open?.text,
          next: next !== t ? next : undefined,
          canGoBack: this.beforeTour !== undefined,
        };
      },
      startTour: (t) => void this.startTour(t),
      goBack: () => {
        const hash = this.beforeTour;
        this.beforeTour = undefined;
        if (hash) location.hash = hash;
      },
    });
    const resize = (): void => {
      const large = ui.diagram.classList.toggle("large");
      ui.diagram.setAttribute("aria-pressed", String(large));
    };
    ui.diagram.addEventListener("click", resize);
    ui.diagram.addEventListener("keydown", (e) => {
      if (e.key === "Enter") resize();
    });
    this.input = new Input(ui.canvas);
    this.hud = new Hud(ui, () => this.input.requestLock());
    this.hud.onObjective = () => {
      const r = this.running;
      if (r) this.showAbout(r, true);
    };
    void loadKeyboardLayout().then((ok) => ok && this.hud.refreshLabels());
    this.commandBar = new CommandBar(ui.commands, (t) => {
      const r = this.running;
      if (r) this.commands[t]?.(r);
    });
    void loadKeyboardLayout().then((ok) => ok && this.commandBar.refreshLabels());
    this.fps = new FpsOverlay(ui.fps, () => this.copyPerformance());
    // No frames are drawn in a hidden tab; that gap is not a slow frame.
    document.addEventListener("visibilitychange", () => {
      this.last = 0;
      this.fps.restart();
    });
    window.addEventListener("resize", () => this.fps.restart());
    this.showFps = devMode() || prefs.showFps.get();
    ui.fps.hidden = !this.showFps;
    this.commands = {
      map: (r) => {
        if (isMapped(r.instance)) this.toggleDiagram();
        else this.notify("This world has no map.", 3);
      },
      hideHelp: () => this.hud.toggleHelp(),
      about: (r) => {
        if (this.hud.aboutOpen) this.hud.closeAbout(r.entry.id);
        else this.showAbout(r, true);
      },
      reset: (r) => {
        this.reset(r.instance);
        const o = this.other.running;
        if (o) this.reset(o.instance);
      },
      copyLink: () => this.copyLink(),
      gallery: (r) => {
        if (this.gallery.isOpen) return this.gallery.close();
        if (this.hud.aboutOpen) this.hud.closeAbout(r.entry.id);
        this.gallery.open(r.entry.id, devMode());
      },
      benchmark: (r) => this.startBenchmark(r.instance),
      compare: (r) => {
        if (this.comparing) return this.closeCompare();
        if (this.gallery.isOpen) this.gallery.close();
        this.gallery.open(r.entry.id, devMode(), false, {
          title: `Compare ${r.entry.title} with…`,
          onPick: (id, p) => void this.openCompare(id, new URLSearchParams(p), "tile"),
        });
      },
    };
  }

  private get running(): Running | undefined {
    return this.host.running;
  }

  private get comparing(): boolean {
    return this.other.running !== undefined;
  }

  /**
   * Opens `id` as the second pane, beside the running world. Both follow the same controls;
   * the panel keeps setting the first.
   */
  private async openCompare(
    id: string,
    params: URLSearchParams,
    intent: "tile" | "link",
  ): Promise<void> {
    const entry = this.cases.find((c) => c.id === id);
    if (!entry) return;
    this.attract = false;
    this.tour.stop(true);
    const loading = this.other.load(
      entry,
      (instance) =>
        intent === "tile"
          ? { ...decodeKnobsWithPresets(params, instance.knobs) }
          : decodeKnobs(params, instance.knobs),
      params.get("at") ?? undefined,
    );
    this.showLoading();
    const result = await loading;
    this.showLoading();
    if (result.kind === "superseded") return;
    if (result.kind === "failed") {
      const why = result.error instanceof Error ? result.error.message : String(result.error);
      this.notify(`Could not open ${entry.title}: ${why}`);
      return;
    }
    if (!result.poseOk) this.poseRefused();
    this.frameFailed = false;
    // A link keeps the views that it holds.
    const views = intent === "link" && (params.has("at") || readHash(location.hash).has("at"));
    this.writeUrl(intent === "tile", views ? this.poseNow() : undefined);
    if (intent === "tile")
      this.notify("Both worlds follow your controls. ⇄ Swap lets the panel set the other.", 6);
  }

  /** Back to one world, also when the second is still loading. */
  private closeCompare(): void {
    if (this.other.state.kind === "idle") return;
    this.other.unload();
    this.showLoading();
    for (const t of this.paneTargets) t.dispose();
    this.paneLabels.hide();
    this.writeUrl();
  }

  /** The panel (and the map) move to the other world. */
  private swapPanes(): void {
    // A world still loading must arrive in the pane that it was opened for.
    if (!this.comparing || this.loading) return;
    [this.host, this.other] = [this.other, this.host];
    const r = this.running;
    if (!r) return;
    this.buildPanel(r);
    this.diagramOn = mapDefault(r.instance);
    this.diagramAge = 1;
    this.hud.setStatus("");
    this.nameView(r);
    this.writeUrl();
  }

  /** Applies a link's `vs` (second world) to the comparison. */
  private followCompare(vs: string | null): void {
    if (!vs) return this.closeCompare();
    const p = readHash(vs);
    const id = this.resolveId(p.get("case"));
    const o = this.other.running;
    if (!o || o.entry.id !== id) {
      void this.openCompare(id, p, "link");
      return;
    }
    this.setKnobs(o, decodeKnobs(p, o.instance.knobs));
    const at = p.get("at");
    if (at !== null && !this.applyPose(o.instance, at)) this.poseRefused();
  }

  async start(): Promise<void> {
    const params = readHash(location.hash);
    const firstVisit = Gallery.firstVisit() && !params.has("case");
    // The world drifts by itself only for a first-time visitor, until they touch anything.
    this.attract = firstVisit && !params.has("at");
    await this.switchTo(this.resolveId(params.get("case")), "boot", params, firstVisit);
    if (Input.touchFirst) {
      this.notify(
        "Touch: drag on the left half to move, on the right half to look; ▲ ▼ go up and down. " +
          "A keyboard and mouse work best.",
        9,
      );
    }
    // A first-time visitor without a link starts at the gallery, over the default world.
    if (firstVisit && this.running) this.gallery.open(this.running.entry.id, devMode(), true);
    window.addEventListener("hashchange", () => this.followLink());
    // A link that is still waiting to be written must not be lost with the page.
    window.addEventListener("pagehide", () => this.url.flush());
    requestAnimationFrame(this.frame);
  }

  /**
   * A pasted or edited link (hash change without reload) switches to the state it describes;
   * a link to the case already running changes its knobs, map and pose in place.
   */
  private followLink(): void {
    const p = readHash(location.hash);
    const id = this.resolveId(p.get("case"));
    const r = this.running;
    this.attract = false;
    if (!r || r.entry.id !== id || this.host.state.kind === "loading") {
      void this.switchTo(id, "link", p);
      return;
    }
    this.tour.stop(true);
    this.setKnobs(r, decodeKnobs(p, r.instance.knobs));
    this.panel?.refresh();
    this.followCompare(p.get("vs"));
    const map = p.get("map");
    this.diagramOn = map ? map === "1" : mapDefault(r.instance);
    this.diagramAge = 1;
    const at = p.get("at");
    const poseOk = at !== null && this.applyPose(r.instance, at);
    if (at !== null && !poseOk) this.poseRefused();
    this.writeUrl(false, poseOk ? at : undefined);
  }

  private resolveId(id: string | null): string {
    return this.cases.find((c) => c.id === id)?.id ?? this.cases[0].id;
  }

  private async startTour(t: Tour): Promise<void> {
    this.attract = false;
    // Remember where the viewer was (world, knobs and view), unless a tour already ran.
    const r0 = this.running;
    if (!this.tour.active && r0) this.beforeTour = this.hashOf(r0, true);
    this.tour.stop(true);
    if (!(await this.switchTo(t.caseId, "tour", new URLSearchParams(t.params ?? {})))) return;
    const r = this.running;
    if (!r) return;
    // Start from the world's own starting point, whatever the viewer did there before.
    if (isResettable(r.instance)) r.instance.reset();
    this.hud.closeAbout();
    this.tour.start(t);
  }

  /** Opens a gallery tile: its world with the tile's knobs and the presets they imply. */
  private openTile(id: string, tileParams: Record<string, string>): void {
    this.attract = false;
    const r = this.running;
    const here = r?.entry.id === id && this.host.state.kind !== "loading";
    if (here && Object.keys(tileParams).length === 0) return;
    this.openView(id, tileParams);
  }

  /** Starts a world from a view, also when that world is already running. */
  private openView(id: string, params: Record<string, string>): void {
    this.attract = false;
    void this.switchTo(id, "tile", new URLSearchParams(params));
  }

  /**
   * Opens a world. The case host builds it while the old one keeps running, then swaps them;
   * this method only adds the shell's side: veil, panel, URL, intro card, tour. A view of the
   * world already running restarts it in place. False if another world took its place meanwhile,
   * or if it failed.
   */
  private async switchTo(
    id: string,
    intent: Intent,
    params: URLSearchParams,
    skipAbout = false,
  ): Promise<boolean> {
    const entry = this.cases.find((c) => c.id === id);
    if (!entry) return false;
    const rules = INTENTS[intent];
    // Any switch the tour did not ask for ends the tour.
    if (!rules.keepsTour) this.tour.stop(true);
    const values = (instance: Case): KnobValues =>
      (rules.presets ? decodeKnobsWithPresets : decodeKnobs)(params, instance.knobs);
    const pose = params.get("at") ?? undefined;
    const inPlace = intent === "tile" && this.running?.entry.id === id;
    const loading = inPlace ? this.host.restart(values, pose) : this.host.load(entry, values, pose);
    this.showLoading();
    const result = await loading;
    this.showLoading();
    if (result.kind === "superseded") return false;
    if (result.kind === "failed") {
      const why = result.error instanceof Error ? result.error.message : String(result.error);
      if (!this.running) throw result.error;
      this.notify(`Could not open ${entry.title}: ${why}`);
      // Put the panel back on the case that is still running.
      this.buildPanel(this.running);
      this.writeUrl();
      return false;
    }
    const r = result.running;
    this.frameFailed = false;
    if (!result.poseOk) this.poseRefused();
    if (this.bench && !this.showFps) this.ui.fps.hidden = true;
    this.bench = false;
    this.buildPanel(r);
    const map = params.get("map");
    this.diagramOn = map ? map === "1" : mapDefault(r.instance);
    this.diagramAge = 1;
    this.hud.setStatus("");
    if (rules.compare === "close") this.closeCompare();
    else if (rules.compare === "follow") this.followCompare(params.get("vs"));
    this.writeUrl(rules.push, result.poseOk ? pose : undefined);
    if (rules.about && !skipAbout) this.showAbout(r, false);
    this.nameView(r);
    return true;
  }

  /** Says in the title and to screen readers which world the panel sets. */
  private nameView(r: Running): void {
    this.ui.canvas.setAttribute("aria-label", `3D view: ${r.instance.about.title}`);
    document.title = `${r.entry.title} · Manifold Explorer`;
  }

  /**
   * Changes knobs from outside the panel. The world takes them at once: a pose that follows is
   * read in the space that they choose.
   */
  private setKnobs(r: Running, values: KnobValues): void {
    Object.assign(r.values, values);
    r.instance.update(0, IDLE_INPUT, r.values);
  }

  private showAbout(r: Running, force: boolean): void {
    // One dialog at a time; the gallery introduces the world itself when it closes.
    if (this.gallery.isOpen) return;
    this.hud.showAbout(r.entry.id, r.instance.about, force, r.entry.challenges);
  }

  private applyPose(instance: Case, tagged: string): boolean {
    if (!isPosable(instance)) return false;
    const body = decodePose(tagged, instance.poseVersion);
    return body !== undefined && instance.setPose(body);
  }

  private poseRefused(): void {
    this.notify("The view in this link could not be restored; starting fresh.", 4);
  }

  private reset(instance: Case): void {
    if (!isResettable(instance)) return;
    this.attract = false;
    this.tour.stop();
    instance.reset();
  }

  private buildPanel(r: Running): void {
    this.panel?.dispose();
    const { entry, instance, values } = r;
    this.panel = new KnobPanel(this.ui.panel, entry.title, instance.knobs, values, {
      onChange: () => {
        this.attract = false;
        this.writeUrlSoon();
      },
      onButton: (key) => {
        this.attract = false;
        instance.onButton?.(key);
      },
      onBenchmark: isBenchmarkable(instance) ? () => this.startBenchmark(instance) : undefined,
      onFps: (on) => {
        this.showFps = on;
        this.ui.fps.hidden = !on;
        prefs.showFps.set(on);
      },
      showFps: this.showFps,
      collapsed: narrow(),
      views: this.views.filter((v) => v.caseId === entry.id),
      onView: (params) => this.openView(entry.id, params),
    });
  }

  private startBenchmark(instance: Case): void {
    if (!isBenchmarkable(instance)) return;
    this.tour.stop();
    instance.benchmark();
    this.bench = true;
    this.fps.restart();
    // The benchmark is about numbers: show them.
    this.ui.fps.hidden = false;
  }

  /** The world that is loading, if any. */
  private get loading(): CaseEntry | undefined {
    for (const { state } of [this.host, this.other])
      if (state.kind === "loading") return state.entry;
    return undefined;
  }

  /** Shows what is loading, or nothing. Read from the hosts, so no way out of a load can leave it. */
  private showLoading(): void {
    const { loading } = this;
    this.ui.loading.textContent = loading ? `Loading ${loading.title}…` : "";
    this.ui.loading.hidden = !loading;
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
    const pose = this.poseNow();
    this.writeUrl(false, pose);
    const done = pose ? "Link to this view copied" : "Link to these settings copied";
    const fallback = (): void => this.notify("Copy the address bar: it now links to this view.", 4);
    this.copyText(location.href, done, fallback);
  }

  /** The view of the first world, as a link writes it. */
  private poseNow(): string | undefined {
    const i = this.running?.instance;
    return i && isPosable(i) ? encodePose(i.poseVersion, i.getPose()) : undefined;
  }

  /** Puts `text` on the clipboard and says so with `done`, or runs `fallback`. */
  private copyText(text: string, done: string, fallback: () => void): void {
    // No clipboard API outside secure contexts (plain http on a LAN address).
    if (!navigator.clipboard) return fallback();
    navigator.clipboard.writeText(text).then(() => this.notify(done, 3), fallback);
  }

  /** Copies the frame-rate line's numbers with what is needed to reproduce them. */
  private copyPerformance(): void {
    const r = this.running;
    const frames = this.fps.summary();
    if (!r || !frames || !this.drawn) return;
    const o = this.other.running;
    const url = new URL(location.href);
    url.hash = this.hashOf(r, true);
    const report = perfReport({
      worlds: o ? [r.entry.title, o.entry.title] : [r.entry.title],
      benchmark: this.bench,
      frames,
      gpuMs: this.gpu.timer.available ? this.gpu.timer.ms : undefined,
      width: this.drawn.width,
      height: this.drawn.height,
      renderScale: renderScale(r),
      pixelRatio: window.devicePixelRatio || 1,
      gpu: this.gpu.adapter.info,
      userAgent: navigator.userAgent,
      link: url.href,
      time: new Date(),
    });
    this.copyText(report, "Performance data copied", () => {
      console.log(report);
      this.notify("Copying is blocked here; the data is in the browser console.", 5);
    });
  }

  /** Redraws the diagram inset at about 30 Hz while it is on and the case has one. */
  private drawDiagram(instance: Case, dt: number): void {
    const el = this.ui.diagram;
    const show = this.diagramOn && isMapped(instance);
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
    instance.diagram({ ctx, width: w, height: h });
  }

  /**
   * The URL is a projection of the view state (`hashFor`). A new world is a new history
   * entry (Back returns to the previous one); knob changes replace the current entry.
   */
  /** Writes the state's link at once: for a single change (a new world, a toggle, a pose). */
  private writeUrl(push = false, pose?: string): void {
    const r = this.running;
    if (!r) return;
    const hash = this.hashOf(r, false, pose);
    if (push) this.url.push(hash);
    else this.url.replaceNow(hash);
    // The URL is written when what is drawn changes; do not average over the change.
    this.fps.restart();
  }

  /** The same for a change that may come on every frame (a slider drag, a tour's glide). */
  private writeUrlSoon(): void {
    this.url.replace(() => (this.running ? this.hashOf(this.running, false) : undefined));
    this.fps.restart();
  }

  /** The link to a running world's state, with its current pose if `withPose`. */
  private hashOf(r: Running, withPose: boolean, pose?: string): string {
    const p =
      pose ??
      (withPose && isPosable(r.instance)
        ? encodePose(r.instance.poseVersion, r.instance.getPose())
        : undefined);
    return hashFor({
      caseId: r.entry.id,
      defs: r.instance.knobs,
      values: r.values,
      mapOn: this.diagramOn,
      mapOnStart: mapDefault(r.instance),
      pose: p,
      vs: this.comparingWith(r, withPose || pose !== undefined),
    });
  }

  /** The second world's own hash (without `#`) for a link to `r`'s view, when comparing. */
  private comparingWith(r: Running, withPose: boolean): string | undefined {
    const o = this.other.running;
    if (!o || r !== this.running) return undefined;
    const p =
      withPose && isPosable(o.instance)
        ? encodePose(o.instance.poseVersion, o.instance.getPose())
        : undefined;
    return hashFor({
      caseId: o.entry.id,
      defs: o.instance.knobs,
      values: o.values,
      mapOn: false,
      mapOnStart: false,
      pose: p,
    }).slice(1);
  }

  /** Challenges reached by the viewer count; the tour's and attract autopilot's do not. */
  private credit(r: Running, reached: readonly string[]): void {
    if (this.tour.active || this.attract) return;
    for (const id of reached) {
      const c = r.entry.challenges?.find((x) => x.id === id);
      if (c && this.hud.complete(r.entry.id, id)) this.notify(`✓ Challenge complete: ${c.text}`, 5);
    }
  }

  /**
   * Split screen: each world draws into its own offscreen target at its own render scale, as
   * if it had the screen to itself; the compositor then puts the pictures side by side (rows
   * on a tall screen). Returns the first pane's target, for the fps readout.
   */
  private renderPanes(encoder: GPUCommandEncoder, panes: readonly Running[]): RenderTarget {
    const canvas = this.gpu.acquireCanvas();
    const cssToPx = canvas.width / Math.max(1, this.ui.canvas.clientWidth);
    const rects = splitRects(canvas.width, canvas.height, panes.length, Math.round(2 * cssToPx));
    let first: RenderTarget | undefined;
    panes.forEach((p, i) => {
      const s = renderScale(p);
      const [, , w, h] = rects[i];
      const t = this.paneTargets[i].target(
        w * s,
        h * s,
        i === 0 ? this.gpu.timer.writes() : undefined,
      );
      p.instance.render(encoder, t);
      first ??= t;
    });
    this.compositor ??= new Compositor(this.gpu);
    this.compositor.draw(
      encoder,
      canvas.view,
      panes.map((_, i) => ({ texture: this.paneTargets[i].texture!, rect: rects[i] })),
    );
    this.paneLabels.update(
      panes.map((p, i) => ({
        title: p.entry.title,
        status: i === 0 ? "" : paneStatus(p.instance),
        rect: rects[i].map((v) => v / cssToPx) as unknown as [number, number, number, number],
      })),
    );
    return first!;
  }

  /** Ends the frame loop for good (the graphics card is gone). */
  stop(): void {
    this.stopped = true;
  }

  private frame = (now: number): void => {
    if (this.stopped) return;
    // Schedule the next frame first, so one bad frame does not stop the app for good.
    requestAnimationFrame(this.frame);
    try {
      this.step(now);
    } catch (e) {
      console.error(e);
      if (!this.frameFailed) {
        this.frameFailed = true;
        const why = e instanceof Error ? e.message : String(e);
        this.notify(`Something went wrong drawing this world: ${why}`, 8);
      }
    }
  };

  private step(now: number): void {
    const begun = performance.now();
    const realDt = this.last ? Math.min((now - this.last) / 1000, 1) : 1 / 60;
    // The simulation never steps more than 0.1 s per frame, however slow the frame.
    const dt = Math.min(realDt, 0.1);
    this.last = now;
    const r = this.running;
    const a = arbitrate(
      this.input.poll(dt),
      {
        modal: this.gallery.isOpen ? "gallery" : this.hud.aboutOpen ? "about" : undefined,
        tour: this.tour.active ? () => this.tour.tick(dt, realDt) : undefined,
        attract:
          this.attract && !settings.reduceMotion && r
            ? { walk: r.instance.controls().mode === "walk" }
            : undefined,
      },
      dt,
    );
    if (a.stopAttract) this.attract = false;
    if (a.stopTour) this.tour.stop();
    const input = a.frame;
    if (r) for (const t of input.actions) this.commands[t]?.(r);
    // Only the viewer's own movement closes the card, not an autopilot.
    if (this.hud.aboutOpen && a.userMoved) this.hud.closeAbout(r?.entry.id);
    if (this.bench && a.userMoved) {
      if (!this.showFps) this.ui.fps.hidden = true;
      this.bench = false;
    }
    if (!r) return;
    const inst = r.instance;
    // The second world of a comparison follows the same controls.
    const o = this.other.running;
    inst.update(dt, input, r.values);
    o?.instance.update(dt, input, o.values);
    for (const e of inst.events?.() ?? []) this.notify(e, 5);
    for (const e of o?.instance.events?.() ?? []) this.notify(`${o!.entry.title}: ${e}`, 5);
    const reached = inst.achieved?.() ?? [];
    if (this.tour.active) this.tour.observe(reached);
    this.credit(r, reached);
    if (o) this.credit(o, o.instance.achieved?.() ?? []);
    this.hud.setStatus(inst.status?.() ?? "", inst.progress?.());
    this.hud.setSpeed(inst.speed?.());
    this.hud.setObjective(r.entry.id, r.entry.challenges ?? []);
    const controls = inst.controls();
    this.hud.update(dt, controls, input.pointerLocked, a.userMoved);
    this.input.offerFlight(controls.lines.find((l) => l.actions?.includes("toggleFly"))?.label);
    this.commandBar.update({
      map: isMapped(inst),
      mapOn: this.diagramOn,
      reset: isResettable(inst),
      helpOpen: this.hud.helpOpen,
      comparing: o !== undefined,
      keyboard: !Input.touchFirst,
    });
    // Bottom-zone slots: the tour box takes the status line's place; the status line docks
    // beside (or, on phones, above) an open map.
    const body = document.body.classList;
    body.toggle("touring", this.tour.active);
    body.toggle("map-open", this.diagramOn && isMapped(inst));
    const encoder = this.gpu.device.createCommandEncoder();
    const target = o ? this.renderPanes(encoder, [r, o]) : this.gpu.acquire(renderScale(r));
    if (!o) inst.render(encoder, target);
    this.gpu.timer.resolve(encoder);
    this.gpu.device.queue.submit([encoder.finish()]);
    this.gpu.timer.collect();
    this.drawDiagram(inst, dt);
    const gpuMs = this.gpu.timer.ms;
    const gpuText = this.gpu.timer.available
      ? `GPU ${Number.isNaN(gpuMs) ? "…" : gpuMs.toFixed(2)} ms`
      : "GPU time n/a";
    this.drawn = { width: target.width, height: target.height };
    // Real time, not the clamped simulation step, which would hide anything below 10 fps.
    this.fps.tick(
      realDt,
      (performance.now() - begun) / 1000,
      `${gpuText} · ${target.width}×${target.height}${this.bench ? " · benchmark view" : ""}`,
    );
  }
}
