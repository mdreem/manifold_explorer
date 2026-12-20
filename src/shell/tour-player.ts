import type { Tour, TourStep } from "./case";
import type { InputFrame } from "./input";

/**
 * Plays a guided tour: steps through its captions on a timer and supplies the autopilot's
 * input. The caption box has "Next" and "I'll take over"; the app stops the tour as soon as
 * the viewer moves, looks or presses a key.
 */
export class TourPlayer {
  private tour?: Tour;
  private step = 0;
  private t = 0;

  constructor(
    private readonly box: HTMLElement,
    /** Called when a step starts, to apply its knobs. */
    private readonly onStep: (step: TourStep) => void,
    private readonly onEnd: (finished: boolean) => void,
  ) {}

  get active(): boolean {
    return this.tour !== undefined;
  }

  start(tour: Tour): void {
    // The tour's buttons need the mouse.
    if (document.pointerLockElement) document.exitPointerLock();
    this.tour = tour;
    this.enter(0);
  }

  stop(finished = false): void {
    if (!this.tour) return;
    this.tour = undefined;
    this.box.hidden = true;
    this.onEnd(finished);
  }

  private enter(i: number): void {
    const tour = this.tour!;
    if (i >= tour.steps.length) {
      this.stop(true);
      return;
    }
    this.step = i;
    this.t = 0;
    const s = tour.steps[i];
    this.onStep(s);
    this.render(tour, s, i);
  }

  private render(tour: Tour, s: TourStep, i: number): void {
    const box = this.box;
    box.replaceChildren();
    const head = document.createElement("div");
    head.className = "tour-head";
    head.textContent = `${tour.title} · ${i + 1} / ${tour.steps.length}`;
    const text = document.createElement("p");
    text.textContent = s.caption;
    box.setAttribute("aria-live", "polite");
    const buttons = document.createElement("div");
    buttons.className = "tour-buttons";
    const next = document.createElement("button");
    next.textContent = i + 1 < tour.steps.length ? "Next ›" : "Finish";
    next.addEventListener("click", () => this.enter(this.step + 1));
    const take = document.createElement("button");
    take.textContent = "I'll take over";
    take.addEventListener("click", () => this.stop());
    buttons.append(next, take);
    box.append(head, text, buttons);
    box.hidden = false;
    // Lets the touch buttons sit above the tour box.
    document.body.style.setProperty("--tour-h", `${box.offsetHeight}px`);
  }

  /** Advances the clock and returns the autopilot's input for this frame. */
  tick(dt: number): Pick<InputFrame, "move" | "look" | "boost"> {
    const idle = { move: [0, 0, 0] as const, look: [0, 0, 0] as const, boost: false };
    if (!this.tour) return idle;
    const s = this.tour.steps[this.step];
    this.t += dt;
    if (this.t >= s.seconds) {
      // The last step stays on screen until the viewer closes it or takes over.
      if (this.step + 1 < this.tour.steps.length) this.enter(this.step + 1);
      return idle;
    }
    const look = s.look ?? [0, 0, 0];
    return {
      move: s.move ?? [0, 0, 0],
      look: [look[0] * dt, look[1] * dt, look[2] * dt],
      boost: s.boost ?? false,
    };
  }
}
