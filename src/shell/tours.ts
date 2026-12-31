import type { ActivityMachine } from "./activity";
import { isPosable, isResettable, type KnobValues, type Tour } from "./case";
import type { Running } from "./case-host";
import type { Dialogs } from "./dialogs";
import { prefs } from "./prefs";
import { type TourPlace, TourPlayer } from "./tour-player";
import { decodePose } from "./url-state";

/** What a tour needs of the shell. */
export interface TourStage {
  /** The world that the tour is in. */
  running(): Running | undefined;
  /** Opens the tour's world. False if that failed or something else was opened meanwhile. */
  open(tour: Tour): Promise<boolean>;
  /** Turns knobs as the viewer would: the panel and the address follow. */
  setKnobs(values: KnobValues): void;
  /** Puts the world at a place where the tour was before. */
  goTo(place: TourPlace): void;
  /** The link to exactly the present view. */
  linkHere(): string | undefined;
  /** Folds the panel, or puts it back as it was. */
  foldPanel(on: boolean): void;
}

/** Guided tours: beginning one, handing over at its end, and the way back to where you were. */
export class Tours {
  /** The link to the viewer's own view before the tour, for "Back to where I was". */
  private before?: string;
  private readonly player: TourPlayer;

  constructor(
    box: HTMLElement,
    private readonly tours: readonly Tour[],
    private readonly stage: TourStage,
    private readonly activity: ActivityMachine,
    private readonly dialogs: Dialogs,
  ) {
    this.player = new TourPlayer(box, {
      place: () => {
        const r = stage.running();
        const pose = r && isPosable(r.instance) ? r.instance.getPose() : undefined;
        return { values: { ...r?.values }, pose };
      },
      goTo: (place) => stage.goTo(place),
      cutTo: (at, values) => {
        const c = stage.running()?.instance;
        const pose = c && isPosable(c) ? decodePose(at, c.poseVersion) : undefined;
        stage.goTo({ values, pose });
      },
      setKnobs: (values) => stage.setKnobs(values),
      current: (key) => stage.running()?.values[key],
      leave: (by) => activity.happened(by),
      endCard: (tour) => this.endCard(tour),
      clearStage: (on) => {
        // On a phone even the folded panel is in the way (style.css).
        document.body.classList.toggle("stage-clear", on);
        stage.foldPanel(on);
      },
      startTour: (tour) => void this.start(tour),
      goBack: () => {
        const link = this.before;
        this.before = undefined;
        if (link) location.hash = link;
      },
    });
  }

  async start(tour: Tour): Promise<void> {
    // Remember where the viewer was (world, knobs and view), unless a tour already ran.
    if (!this.activity.is("touring")) this.before = this.stage.linkHere() ?? this.before;
    this.activity.happened("open");
    if (!(await this.stage.open(tour))) return;
    const instance = this.stage.running()?.instance;
    if (!instance) return;
    // Start from the world's own starting point, whatever the viewer did there before.
    if (isResettable(instance)) instance.reset();
    this.dialogs.dismissAbout();
    this.activity.happened("tour");
    this.player.start(tour);
  }

  /** The viewer reads a closer look, and the world should wait for them. */
  get held(): boolean {
    return this.player.held;
  }

  /** Puts the caption box away; the activity has changed. */
  hide(): void {
    this.player.hide();
  }

  /** Advances the tour and returns the autopilot's input for this frame. */
  tick(dt: number, realDt: number): ReturnType<TourPlayer["tick"]> {
    return this.player.tick(dt, realDt);
  }

  /** Milestones the world reported this frame (they end steps that wait for them). */
  observe(ids: readonly string[]): void {
    this.player.observe(ids);
  }

  private endCard(tour: Tour): { challenge?: string; next?: Tour; canGoBack: boolean } {
    const entry = this.stage.running()?.entry;
    const left = entry?.challenges?.filter((c) => !prefs.done(entry.id, c.id).get());
    const open = left?.find((c) => c.id === tour.yourTurn) ?? left?.[0];
    const next = this.tours[(this.tours.indexOf(tour) + 1) % this.tours.length];
    return {
      challenge: open?.text,
      next: next !== tour ? next : undefined,
      canGoBack: this.before !== undefined,
    };
  }
}
