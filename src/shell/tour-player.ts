import type { KnobValue, KnobValues, Tour, TourDetail } from "./case";
import type { InputFrame } from "./input";
import { TourRun } from "./tour-run";

/** The state of the world when a step began. */
export interface TourPlace {
  readonly values: KnobValues;
  readonly pose?: string;
}

export interface TourHooks {
  /** Where the world is now, and back to such a place. */
  place(): TourPlace;
  goTo(place: TourPlace): void;
  /** Puts the world at a pose as a link writes it, with these knob values. */
  cutTo(at: string, values: KnobValues): void;
  /** Set knob values (once, or every frame of a glide). */
  setKnobs(values: KnobValues): void;
  /** The world's current value of a knob. */
  current(key: string): KnobValue | undefined;
  /** The viewer leaves the tour: closes it at its end, or takes the controls mid-way. */
  leave(by: "finish" | "takeOver"): void;
  /** What the end card offers. */
  endCard(tour: Tour): { challenge?: string; next?: Tour; canGoBack: boolean };
  startTour(tour: Tour): void;
  /** Folds the panel away while the tour tells its story, and gives it back for its last step. */
  clearStage(on: boolean): void;
  /** Back to the world and view the viewer had before the tour. */
  goBack(): void;
}

function button(text: string, onClick: () => void, primary = false): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = text;
  if (primary) b.className = "primary";
  b.addEventListener("click", onClick);
  return b;
}

/** Where the pages of docs/ can be read. */
const DOCS = "https://github.com/mdreem/manifold_explorer/blob/master/docs/";

/**
 * Shows a guided tour: the caption box with the steps done and to come, Back / Next, and an end card that hands
 * over ("Your turn"). The timing and autopilot live in `TourRun`. Whether a tour is on at all is
 * for the shell's `ActivityMachine` to say, which has it shown and hidden.
 */
export class TourPlayer {
  private run?: TourRun;
  private bar?: HTMLElement;
  private reading = false;
  /** The world at the start of each step so far: a caption is only true from there. */
  private places: TourPlace[] = [];

  constructor(
    private readonly box: HTMLElement,
    private readonly hooks: TourHooks,
  ) {
    // Lets the touch buttons sit above the tour box, however its text wraps.
    new ResizeObserver(() =>
      document.body.style.setProperty("--tour-h", `${box.offsetHeight}px`),
    ).observe(box);
  }

  /** The viewer reads a closer look: time stands still for the tour and its world. */
  get held(): boolean {
    return this.reading;
  }

  start(tour: Tour): void {
    // The tour's buttons need the mouse.
    if (document.pointerLockElement) document.exitPointerLock();
    this.run = new TourRun(tour, (k) => this.hooks.current(k));
    this.places = [];
    document.body.classList.toggle("no-speed", tour.hideSpeed === true);
    this.enter(0);
  }

  hide(): void {
    this.run = undefined;
    this.reading = false;
    this.box.hidden = true;
    document.body.classList.remove("no-speed");
    this.hooks.clearStage(false);
  }

  /** Milestones the world reported this frame (they end steps that wait for them). */
  observe(ids: readonly string[]): void {
    this.run?.observe(ids);
  }

  private enter(i: number): void {
    const run = this.run!;
    this.places[i] = this.hooks.place();
    this.hooks.clearStage(i < run.tour.steps.length - 1);
    const now = run.enter(i);
    const { at } = run.stepDef;
    if (at !== undefined) this.hooks.cutTo(at, now);
    else if (Object.keys(now).length) this.hooks.setKnobs(now);
    this.render(run);
  }

  private back(i: number): void {
    const place = this.places[i];
    // Not the ends of the glides of the step that is left: they belong to what came later.
    this.run?.dropGlides();
    if (place) this.hooks.goTo(place);
    this.enter(i);
  }

  private render(run: TourRun): void {
    const { tour, step: i } = run;
    const s = run.stepDef;
    const box = this.box;
    // Somebody who works the buttons from the keyboard stays on them.
    const keyboard = box.querySelector(":focus-visible") !== null;
    box.replaceChildren();
    this.reading = false;
    box.setAttribute("aria-live", "polite");
    const head = document.createElement("div");
    head.className = "tour-head";
    const count = document.createElement("strong");
    count.textContent = `Step ${i + 1} of ${tour.steps.length}`;
    head.append(`${tour.title} · `, count);
    // One piece per step: those behind us are full, the present one fills up.
    const track = document.createElement("div");
    track.className = "tour-progress";
    track.setAttribute("aria-hidden", "true"); // The count above says it in words.
    const fills = tour.steps.map((_, k) => {
      const piece = document.createElement("div");
      const fill = document.createElement("div");
      if (k < i) fill.style.width = "100%";
      piece.append(fill);
      track.append(piece);
      return fill;
    });
    this.bar = fills[i];
    const text = document.createElement("p");
    text.textContent = s.caption;
    const buttons = document.createElement("div");
    buttons.className = "tour-buttons";
    if (i > 0) buttons.append(button("‹ Back", () => this.back(i - 1)));
    box.append(head, track);
    if (s.recall && run.answer) {
      const guess = document.createElement("p");
      guess.className = "tour-guess";
      guess.textContent = `Your guess: ${run.answer}`;
      box.append(guess);
    }
    box.append(text);
    if (s.more) box.append(...this.closerLook(s.more));
    if (run.isLast) {
      const end = this.hooks.endCard(tour);
      if (end.challenge) {
        const turn = document.createElement("p");
        turn.className = "tour-turn";
        turn.textContent = `Your turn: ${end.challenge}`;
        box.append(turn);
      }
      buttons.append(button("Explore this world", () => this.hooks.leave("finish"), true));
      if (end.next) {
        const next = end.next;
        buttons.append(button(`Next tour: ${next.title}`, () => this.hooks.startTour(next)));
      }
      if (end.canGoBack) {
        buttons.append(
          button("Back to where I was", () => {
            this.hooks.leave("finish");
            this.hooks.goBack();
          }),
        );
      }
    } else if (s.ask) {
      for (const answer of s.ask)
        buttons.append(
          button(
            answer,
            () => {
              run.answer = answer;
              this.enter(i + 1);
            },
            true,
          ),
        );
      buttons.append(button("I'll take over", () => this.hooks.leave("takeOver")));
    } else {
      buttons.append(button("Next ›", () => this.enter(i + 1), true));
      buttons.append(button("I'll take over", () => this.hooks.leave("takeOver")));
    }
    box.append(buttons);
    box.hidden = false;
    if (keyboard) buttons.querySelector<HTMLElement>(".primary")?.focus();
  }

  /** The button with the concept's name, and the text that it unfolds. */
  private closerLook({ concept, text, doc }: TourDetail): HTMLElement[] {
    const body = document.createElement("div");
    body.className = "tour-more";
    body.id = "tour-more";
    body.hidden = true;
    const p = document.createElement("p");
    p.textContent = text;
    if (doc) {
      const a = document.createElement("a");
      a.href = DOCS + doc;
      a.target = "_blank";
      a.rel = "noopener";
      a.textContent = "Read more";
      p.append(" ", a);
    }
    body.append(p);
    const toggle = button(`Closer look: ${concept}`, () => {
      this.reading = !this.reading;
      body.hidden = !this.reading;
      toggle.setAttribute("aria-expanded", String(this.reading));
    });
    toggle.className = "tour-look";
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-controls", body.id);
    return [toggle, body];
  }

  /** Advances the clock and returns the autopilot's input for this frame. */
  tick(dt: number, realDt = dt): Pick<InputFrame, "move" | "look" | "boost"> {
    const run = this.run;
    if (!run || this.reading) return { move: [0, 0, 0], look: [0, 0, 0], boost: false };
    const r = run.tick(dt, realDt);
    if (r.knobs) this.hooks.setKnobs(r.knobs);
    if (this.bar) this.bar.style.width = `${Math.round(run.progress * 100)}%`;
    if (r.done) this.enter(run.step + 1);
    return r.autopilot;
  }
}
