import { ActivityMachine, type Transition } from "./activity";
import { arbitrate } from "./arbitrate";
import { loadKeyboardLayout, type Trigger } from "./bindings";
import type { Case, CaseEntry, KnobValues, StartView, Tour } from "./case";
import { isBenchmarkable, isMapped, isPosable, isResettable } from "./case";
import { IDLE_INPUT, type LoadResult, type Running } from "./case-host";
import { copyText } from "./clipboard";
import { CommandBar } from "./command-bar";
import { Dialogs } from "./dialogs";
import { FrameRate } from "./frame-rate";
import { Gallery } from "./gallery";
import type { GpuSurface } from "./gpu";
import { Hud } from "./hud";
import { Input, type InputFrame } from "./input";
import { KnobPanel } from "./knob-panel";
import { MapInset, mapOnStart, narrow } from "./map-inset";
import { type Errand, NewVersion } from "./new-version";
import { Panes, renderScale } from "./panes";
import { settings } from "./settings";
import { Tours } from "./tours";
import { UrlWriter } from "./url-writer";
import { decodeKnobs, decodeKnobsWithPresets, decodePose, readHash } from "./url-state";
import { linkTo, poseOf } from "./view-link";

/** True with `?dev` in the page URL: developer cases are listed and the frame rate shown. */
function devMode(): boolean {
  return new URLSearchParams(location.search).has("dev");
}

/** The parts of the page. */
export interface AppElements {
  readonly canvas: HTMLCanvasElement;
  readonly panel: HTMLElement;
  readonly fps: HTMLElement;
  readonly legend: HTMLElement;
  readonly about: HTMLElement;
  readonly diagram: HTMLCanvasElement;
  readonly loading: HTMLElement;
  readonly notice: HTMLElement;
  readonly status: HTMLElement;
  readonly speed: HTMLElement;
  readonly objective: HTMLElement;
  readonly gallery: HTMLElement;
  readonly tour: HTMLElement;
  readonly commands: HTMLElement;
  readonly panes: HTMLElement;
}

/** Why a world is opened; decides history, the intro card, presets and the comparison. */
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
  /**
   * The second pane of a comparison: "follow" the link (open it if the link has `vs`, else
   * close it), "keep" it, or "close" it.
   */
  readonly compare: "follow" | "keep" | "close";
}

const INTENTS: Record<Intent, IntentRules> = {
  boot: { push: false, about: true, presets: false, compare: "follow" },
  tile: { push: true, about: true, presets: true, compare: "keep" },
  link: { push: false, about: true, presets: false, compare: "follow" },
  tour: { push: true, about: false, presets: true, compare: "close" },
};

/** Reads a link's or a tile's knobs for the world that they are for. */
const knobsFrom =
  (params: URLSearchParams, presets: boolean) =>
  (instance: Case): KnobValues =>
    (presets ? decodeKnobsWithPresets : decodeKnobs)(params, instance.knobs);

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/**
 * The shell's coordinator: it runs the frame loop, opens worlds and keeps the address in step, and
 * connects the parts. What each part is about it does not know itself:
 * - who steers (the viewer, a tour, the first drift, the benchmark): `ActivityMachine`
 * - the worlds on screen, one or two, and loading them: `Panes`, with a `CaseHost` for each
 * - the gallery and the About card: `Dialogs`
 * - tours: `Tours`; the map: `MapInset`; the frame rate: `FrameRate`; links: `view-link`
 */
export class App {
  private readonly activity = new ActivityMachine((t) => this.activityChanged(t));
  private readonly panes: Panes;
  private readonly dialogs: Dialogs;
  private readonly tours: Tours;
  private readonly map: MapInset;
  private readonly frameRate: FrameRate;
  private readonly hud: Hud;
  private readonly commandBar: CommandBar;
  private readonly input: Input;
  private readonly url = new UrlWriter();
  private readonly newVersion = new NewVersion();
  private panel?: KnobPanel;
  private last = 0;
  private frameFailed = false;
  private stopped = false;
  /** What each one-shot key does (Command table). */
  private readonly commands: Partial<Record<Trigger, (r: Running) => void>> = {
    map: (r) => {
      if (!isMapped(r.instance)) return this.notify("This world has no map.", 3);
      this.map.toggle();
      this.writeUrl();
    },
    hideHelp: () => this.hud.toggleHelp(),
    about: () => this.dialogs.toggleAbout(),
    reset: (r) => {
      this.reset(r.instance);
      const second = this.panes.second.running;
      if (second) this.reset(second.instance);
    },
    copyLink: () => this.copyLink(),
    gallery: () => this.dialogs.toggleGallery(),
    benchmark: (r) => this.startBenchmark(r.instance),
    compare: () => {
      if (this.panes.comparing) return this.closeCompare();
      this.dialogs.pickSecond((id, p) => void this.openCompare(id, new URLSearchParams(p), "tile"));
    },
  };

  constructor(
    private readonly gpu: GpuSurface,
    private readonly cases: readonly CaseEntry[],
    private readonly views: readonly StartView[],
    private readonly allTours: readonly Tour[],
    private readonly ui: AppElements,
  ) {
    const dev = devMode();
    this.panes = new Panes(gpu, settings, ui.canvas, ui.panes, {
      swap: () => this.swapPanes(),
      close: () => this.closeCompare(),
    });
    this.map = new MapInset(ui.diagram);
    this.input = new Input(ui.canvas);
    this.hud = new Hud(ui, () => this.input.requestLock());
    this.hud.onObjective = () => this.dialogs.showAbout();
    this.dialogs = new Dialogs(
      ui.gallery,
      { cases, views, tours: allTours },
      this.hud,
      {
        openWorld: (id, params) => this.openTile(id, params),
        startTour: (tour) => void this.tours.start(tour),
      },
      () => this.running,
      dev,
    );
    this.tours = new Tours(
      ui.tour,
      allTours,
      {
        running: () => this.running,
        open: (t) =>
          this.switchTo(t.caseId, "tour", new URLSearchParams(t.params ?? {}), {
            errand: { kind: "tour", id: t.id },
          }),
        setKnobs: (values) => {
          const r = this.running;
          if (!r) return;
          Object.assign(r.values, values);
          this.panel?.refresh();
          this.writeUrlSoon();
        },
        goTo: ({ values, pose }) => {
          const r = this.running;
          if (!r) return;
          this.setKnobs(r, values);
          if (pose !== undefined && isPosable(r.instance)) r.instance.setPose(pose);
          this.panel?.refresh();
        },
        linkHere: () => this.link(true),
        foldPanel: (on) => this.panel?.fold(on),
      },
      this.activity,
      this.dialogs,
    );
    this.commandBar = new CommandBar(ui.commands, (t) => this.command(t));
    void loadKeyboardLayout().then((ok) => {
      if (!ok) return;
      this.hud.refreshLabels();
      this.commandBar.refreshLabels();
    });
    this.frameRate = new FrameRate(ui.fps, gpu, dev, () => this.copyPerformance());
    // No frames are drawn in a hidden tab; that gap is not a slow frame.
    document.addEventListener("visibilitychange", () => {
      this.last = 0;
      this.frameRate.restart();
    });
    window.addEventListener("resize", () => this.frameRate.restart());
  }

  /** The world the panel sets (the left or top pane when comparing). */
  private get running(): Running | undefined {
    return this.panes.first.running;
  }

  private command(t: Trigger): void {
    const r = this.running;
    if (r) this.commands[t]?.(r);
  }

  /** Does what a change of activity asks for, whatever caused it. */
  private activityChanged({ from, to, by }: Transition): void {
    if (from === "touring") {
      this.tours.hide();
      // Who chose to leave the tour for something else knows it.
      if (by === "takeOver" || by === "benchmark") this.notify("You have the controls.", 3);
    }
    if (from === "benchmark" || to === "benchmark")
      this.frameRate.showForBenchmark(to === "benchmark");
  }

  // ---- Opening worlds ----

  async start(): Promise<void> {
    const params = readHash(location.hash);
    const firstVisit = Gallery.firstVisit() && !params.has("case");
    // The world drifts by itself only for a first-time visitor, until they touch anything.
    if (firstVisit && !params.has("at")) this.activity.happened("firstVisit");
    await this.switchTo(this.resolveId(params.get("case")), "boot", params, {
      skipAbout: firstVisit,
    });
    if (Input.touchFirst) {
      this.notify(
        "Touch: drag on the left half to move, on the right half to look; ▲ ▼ go up and down. " +
          "A keyboard and mouse work best.",
        9,
      );
    }
    // A first-time visitor without a link starts at the gallery, over the default world.
    if (firstVisit) this.dialogs.openGallery(true);
    window.addEventListener("hashchange", () => this.followLink());
    // A link that is still waiting to be written must not be lost with the page.
    window.addEventListener("pagehide", () => this.url.flush());
    requestAnimationFrame(this.frame);
    const errand = this.newVersion.take();
    if (errand) this.run(errand);
  }

  /** Does what the viewer asked for before the page was reloaded for a new version. */
  private run(errand: Errand): void {
    if (errand.kind === "address") return;
    if (errand.kind === "tour") {
      const tour = this.allTours.find((t) => t.id === errand.id);
      if (tour) void this.tours.start(tour);
      return;
    }
    const params = new URLSearchParams(errand.params);
    if (errand.kind === "view") this.openView(errand.id, Object.fromEntries(params));
    else void this.openCompare(errand.id, params, errand.intent);
  }

  /**
   * After a world failed to open: if that is because the site was deployed since this page was
   * opened, reloads the page, which then does `errand`. True if so, or if the viewer has opened
   * something else meanwhile; then the failure is of no interest any more.
   */
  private async outdated(errand: Errand): Promise<boolean> {
    const before = this.running;
    const isOut = await this.newVersion.isOut();
    if (this.running !== before || this.panes.loading) return true;
    if (!isOut) return false;
    // Come back to the present view, unless the address already is what was asked for.
    if (errand.kind === "address") this.url.cancel();
    else this.writeUrl(false, this.poseNow());
    return this.newVersion.reload(errand);
  }

  /**
   * A pasted or edited link (hash change without reload) switches to the state it describes;
   * a link to the case already running changes its knobs, map and pose in place.
   */
  private followLink(): void {
    const p = readHash(location.hash);
    const id = this.resolveId(p.get("case"));
    const r = this.running;
    this.activity.happened("open");
    if (!r || r.entry.id !== id || this.panes.first.state.kind === "loading") {
      void this.switchTo(id, "link", p);
      return;
    }
    this.setKnobs(r, decodeKnobs(p, r.instance.knobs));
    this.panel?.refresh();
    this.followCompare(p.get("vs"));
    this.map.startWith(r.instance, p.get("map"));
    const at = p.get("at");
    const poseOk = at !== null && this.applyPose(r.instance, at);
    if (at !== null && !poseOk) this.poseRefused();
    this.writeUrl(false, poseOk ? at : undefined);
  }

  private resolveId(id: string | null): string {
    return this.cases.find((c) => c.id === id)?.id ?? this.cases[0].id;
  }

  /** Opens a gallery tile: its world with the tile's knobs and the presets they imply. */
  private openTile(id: string, params: Record<string, string>): void {
    this.activity.happened("touch");
    const here = this.running?.entry.id === id && this.panes.first.state.kind !== "loading";
    if (here && Object.keys(params).length === 0) return;
    this.openView(id, params);
  }

  /** Starts a world from a view, also when that world is already running. */
  private openView(id: string, params: Record<string, string>): void {
    this.activity.happened("open");
    void this.switchTo(id, "tile", new URLSearchParams(params));
  }

  /**
   * Opens a world. The case host builds it while the old one keeps running, then swaps them;
   * this method only adds the shell's side: veil, panel, URL, intro card. A view of the
   * world already running restarts it in place. False if another world took its place meanwhile,
   * or if it failed. `errand`: how to ask for the same again after a reload.
   */
  private async switchTo(
    id: string,
    intent: Intent,
    params: URLSearchParams,
    { skipAbout = false, errand }: { skipAbout?: boolean; errand?: Errand } = {},
  ): Promise<boolean> {
    const entry = this.cases.find((c) => c.id === id);
    if (!entry) return false;
    const rules = INTENTS[intent];
    const values = knobsFrom(params, rules.presets);
    const pose = params.get("at") ?? undefined;
    const host = this.panes.first;
    const inPlace = intent === "tile" && this.running?.entry.id === id;
    const result = await this.veiled(
      inPlace ? host.restart(values, pose) : host.load(entry, values, pose),
    );
    if (result.kind === "superseded") return false;
    if (result.kind === "failed") {
      const view: Errand = { kind: "view", id, params: params.toString() };
      if (await this.outdated(errand ?? (intent === "tile" ? view : { kind: "address" })))
        return false;
      if (!this.running) throw result.error;
      this.openFailed(entry, result.error);
      // Put the panel back on the case that is still running.
      this.buildPanel(this.running);
      this.writeUrl();
      return false;
    }
    const r = result.running;
    this.frameFailed = false;
    if (!result.poseOk) this.poseRefused();
    this.activity.happened("opened");
    this.present(r, params.get("map"));
    if (rules.compare === "close") this.closeCompare();
    else if (rules.compare === "follow") this.followCompare(params.get("vs"));
    this.writeUrl(rules.push, result.poseOk ? pose : undefined);
    if (rules.about && !skipAbout) this.dialogs.introduce();
    this.nameView(r);
    return true;
  }

  /** Gives the panel and the map to `r`, now the first world. */
  private present(r: Running, map: string | null = null): void {
    this.buildPanel(r);
    this.map.startWith(r.instance, map);
    this.hud.setStatus("");
  }

  /**
   * Says in the title and to screen readers which world the panel sets. Only after the address is
   * written: until then the title belongs to the entry in the browser's history that is left.
   */
  private nameView(r: Running): void {
    this.ui.canvas.setAttribute("aria-label", `3D view: ${r.instance.about.title}`);
    document.title = `${r.entry.title} · Manifold Explorer`;
  }

  /** Waits for a load, and shows meanwhile what is loading. */
  private async veiled(loading: LoadResult | Promise<LoadResult>): Promise<LoadResult> {
    this.showLoading();
    const result = await loading;
    this.showLoading();
    return result;
  }

  /** Shows what is loading, or nothing. Read from the hosts, so no way out of a load can leave it. */
  private showLoading(): void {
    const { loading } = this.panes;
    this.ui.loading.textContent = loading ? `Loading ${loading.title}…` : "";
    this.ui.loading.hidden = !loading;
  }

  private openFailed(entry: CaseEntry, error: unknown): void {
    this.notify(`Could not open ${entry.title}: ${messageOf(error)}`);
  }

  private poseRefused(): void {
    this.notify("The view in this link could not be restored; starting fresh.", 4);
  }

  private applyPose(instance: Case, tagged: string): boolean {
    if (!isPosable(instance)) return false;
    const body = decodePose(tagged, instance.poseVersion);
    return body !== undefined && instance.setPose(body);
  }

  // ---- Comparing ----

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
    this.activity.happened("open");
    const values = knobsFrom(params, intent === "tile");
    const result = await this.veiled(
      this.panes.second.load(entry, values, params.get("at") ?? undefined),
    );
    if (result.kind === "superseded") return;
    if (result.kind === "failed") {
      const errand: Errand = { kind: "compare", id, params: params.toString(), intent };
      if (!(await this.outdated(errand))) this.openFailed(entry, result.error);
      return;
    }
    if (!result.poseOk) this.poseRefused();
    this.frameFailed = false;
    // A link keeps the views that it holds.
    const views = intent === "link" && (params.has("at") || readHash(location.hash).has("at"));
    this.writeUrl(intent === "tile", views && this.poseNow());
    if (intent === "tile")
      this.notify("Both worlds follow your controls. ⇄ Swap lets the panel set the other.", 6);
  }

  /** Back to one world, also when the second is still loading. */
  private closeCompare(): void {
    if (!this.panes.closeSecond()) return;
    this.showLoading();
    this.writeUrl();
  }

  /** The panel (and the map) move to the other world. */
  private swapPanes(): void {
    const r = this.panes.swap() && this.running;
    if (!r) return;
    this.present(r);
    this.nameView(r);
    this.writeUrl();
  }

  /** Applies a link's `vs` (second world) to the comparison. */
  private followCompare(vs: string | null): void {
    if (!vs) return this.closeCompare();
    const p = readHash(vs);
    const id = this.resolveId(p.get("case"));
    const o = this.panes.second.running;
    if (!o || o.entry.id !== id) {
      void this.openCompare(id, p, "link");
      return;
    }
    this.setKnobs(o, decodeKnobs(p, o.instance.knobs));
    const at = p.get("at");
    if (at !== null && !this.applyPose(o.instance, at)) this.poseRefused();
  }

  // ---- The running world ----

  /**
   * Changes knobs from outside the panel. The world takes them at once: a pose that follows is
   * read in the space that they choose.
   */
  private setKnobs(r: Running, values: KnobValues): void {
    Object.assign(r.values, values);
    r.instance.update(0, IDLE_INPUT, r.values);
  }

  private reset(instance: Case): void {
    if (!isResettable(instance)) return;
    this.activity.happened("takeOver");
    instance.reset();
  }

  private startBenchmark(instance: Case): void {
    if (!isBenchmarkable(instance)) return;
    this.activity.happened("benchmark");
    instance.benchmark();
    this.frameRate.restart();
  }

  private buildPanel(r: Running): void {
    this.panel?.dispose();
    const { entry, instance, values } = r;
    this.panel = new KnobPanel(this.ui.panel, entry.title, instance.knobs, values, {
      onChange: () => {
        this.activity.happened("touch");
        this.writeUrlSoon();
      },
      onButton: (key) => {
        this.activity.happened("touch");
        instance.onButton?.(key);
      },
      onBenchmark: isBenchmarkable(instance) ? () => this.startBenchmark(instance) : undefined,
      onFps: (on) => this.frameRate.showAlways(on),
      showFps: this.frameRate.always,
      collapsed: narrow(),
      views: this.views.filter((v) => v.caseId === entry.id),
      onView: (params) => this.openView(entry.id, params),
    });
  }

  private notify(text: string, seconds = 6): void {
    this.hud.notify(text, seconds);
  }

  /** Challenges reached by the viewer count; the tour's and the first drift's do not. */
  private credit(r: Running, reached: readonly string[]): void {
    if (this.activity.is("touring") || this.activity.is("drifting")) return;
    for (const id of reached) {
      const c = r.entry.challenges?.find((x) => x.id === id);
      if (c && this.hud.complete(r.entry.id, id)) this.notify(`✓ Challenge complete: ${c.text}`, 5);
    }
  }

  // ---- The address, and copying ----

  /** The link to what is on screen (`linkTo`); undefined before the first world is there. */
  private link(poses: boolean | string = false): string | undefined {
    const first = this.running;
    if (!first) return undefined;
    const second = this.panes.second.running;
    const map = { mapOn: this.map.wanted, mapOnStart: mapOnStart(first.instance) };
    return linkTo({ first, second, ...map }, poses);
  }

  /** The view of the first world, as a link writes it. */
  private poseNow(): string | false {
    return (this.running && poseOf(this.running.instance)) ?? false;
  }

  /**
   * Writes the state's link at once: for a single change (a new world, a toggle, a pose). The
   * address only ever shows the state (`linkTo`). A new world is a new history entry (`push`),
   * so that Back returns to the previous one; other changes replace the current entry.
   */
  private writeUrl(push = false, pose: string | false = false): void {
    const link = this.link(pose);
    if (link === undefined) return;
    if (push) this.url.push(link);
    else this.url.replaceNow(link);
    // The URL is written when what is drawn changes; do not average over the change.
    this.frameRate.restart();
  }

  /** The same for a change that may come on every frame (a slider drag, a tour's glide). */
  private writeUrlSoon(): void {
    this.url.replace(() => this.link());
    this.frameRate.restart();
  }

  /** Puts the current view (knobs, map and camera pose) in the URL and on the clipboard. */
  private async copyLink(): Promise<void> {
    const pose = this.poseNow();
    this.writeUrl(false, pose);
    if (await copyText(location.href))
      this.notify(pose ? "Link to this view copied" : "Link to these settings copied", 3);
    else this.notify("Copy the address bar: it now links to this view.", 4);
  }

  /** Copies the frame-rate line's numbers with what is needed to reproduce them. */
  private async copyPerformance(): Promise<void> {
    const r = this.running;
    if (!r) return;
    const url = new URL(location.href);
    url.hash = this.link(true) ?? "";
    const second = this.panes.second.running;
    const report = this.frameRate.report({
      worlds: second ? [r.entry.title, second.entry.title] : [r.entry.title],
      renderScale: renderScale(r),
      benchmark: this.activity.is("benchmark"),
      link: url.href,
    });
    if (report === undefined) return;
    if (await copyText(report)) return this.notify("Performance data copied", 3);
    console.log(report);
    this.notify("Copying is blocked here; the data is in the browser console.", 5);
  }

  // ---- Frames ----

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
        this.notify(`Something went wrong drawing this world: ${messageOf(e)}`, 8);
      }
    }
  };

  /** One frame: who steers, what the worlds do, what the page says about it, the picture. */
  private step(now: number): void {
    const begun = performance.now();
    const realDt = this.last ? Math.min((now - this.last) / 1000, 1) : 1 / 60;
    // The simulation never steps more than 0.1 s per frame, however slow the frame.
    const dt = Math.min(realDt, 0.1);
    this.last = now;
    const { input, userMoved } = this.steer(dt, realDt);
    const r = this.running;
    if (!r) return;
    // The second world of a comparison follows the same controls.
    const o = this.panes.second.running;
    // A world waits for whoever reads its card, or what it shows would be over before they look. The
    // drift of a first visit goes on: it is there to be seen behind the card.
    const reading = this.dialogs.open === "about" && !this.activity.is("drifting");
    const passed = this.tours.held || reading ? 0 : dt;
    r.instance.update(passed, input, r.values);
    o?.instance.update(passed, input, o.values);
    this.report(r, o);
    this.updateHud(r, dt, input, userMoved);
    const encoder = this.gpu.device.createCommandEncoder();
    const target = this.panes.render(encoder, r);
    this.gpu.timer.resolve(encoder);
    this.gpu.device.queue.submit([encoder.finish()]);
    this.gpu.timer.collect();
    this.map.draw(r.instance, dt, target.width / target.height);
    // Real time, not the clamped simulation step, which would hide anything below 10 fps.
    const cpu = (performance.now() - begun) / 1000;
    this.frameRate.tick(realDt, cpu, target, this.activity.is("benchmark"));
  }

  /** Decides who steers in this frame, and does what the keys ask for. */
  private steer(dt: number, realDt: number): { input: InputFrame; userMoved: boolean } {
    const { activity } = this;
    const r = this.running;
    const a = arbitrate(
      this.input.poll(dt),
      {
        modal: this.dialogs.open,
        tour: activity.is("touring") ? () => this.tours.tick(dt, realDt) : undefined,
        attract:
          activity.is("drifting") && !settings.reduceMotion && r
            ? { walk: r.instance.controls().mode === "walk" }
            : undefined,
      },
      dt,
    );
    if (a.stopAttract) activity.happened("touch");
    if (a.stopTour) activity.happened("takeOver");
    for (const t of a.frame.actions) this.command(t);
    if (a.userMoved) {
      // Only the viewer's own movement closes the card, not an autopilot.
      this.dialogs.closeAbout();
      activity.happened("move");
    }
    return { input: a.frame, userMoved: a.userMoved };
  }

  /** Passes on what happened in the worlds: events, milestones and challenges. */
  private report(r: Running, o: Running | undefined): void {
    for (const e of r.instance.events?.() ?? []) this.notify(e, 5);
    for (const e of o?.instance.events?.() ?? []) this.notify(`${o!.entry.title}: ${e}`, 5);
    const reached = r.instance.achieved?.() ?? [];
    if (this.activity.is("touring")) this.tours.observe(reached);
    this.credit(r, reached);
    if (o) this.credit(o, o.instance.achieved?.() ?? []);
  }

  private updateHud({ entry, instance }: Running, dt: number, input: InputFrame, moved: boolean) {
    const mapped = isMapped(instance);
    this.hud.setStatus(instance.status?.() ?? "", instance.progress?.(), instance.course?.());
    this.hud.setSpeed(instance.speed?.());
    this.hud.setObjective(entry.id, entry.challenges ?? []);
    const controls = instance.controls();
    this.hud.update(dt, controls, input.pointerLocked, moved);
    this.input.offerFlight(controls.lines.find((l) => l.actions?.includes("toggleFly"))?.label);
    this.commandBar.update({
      map: mapped,
      mapOn: this.map.wanted,
      reset: isResettable(instance),
      helpOpen: this.hud.helpOpen,
      comparing: this.panes.comparing,
      keyboard: !Input.touchFirst,
    });
    // Bottom-zone slots: the tour box takes the status line's place; the status line docks
    // beside (or, on phones, above) an open map.
    const body = document.body.classList;
    body.toggle("touring", this.activity.is("touring"));
    body.toggle("map-open", this.map.wanted && mapped);
  }
}
