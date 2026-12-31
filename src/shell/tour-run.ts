import type { KnobValue, KnobValues, Tour, TourStep } from "./case";
import type { InputFrame } from "./input";

type Autopilot = Pick<InputFrame, "move" | "look" | "boost">;

const IDLE: Autopilot = { move: [0, 0, 0], look: [0, 0, 0], boost: false };
/** Time limit for a step that waits for a milestone and gives none. */
const UNTIL_LIMIT = 40;
const DEFAULT_TWEEN = 2;

/** Seconds to read a caption: a short pause plus about 200 words a minute. */
export function readingTime(caption: string): number {
  const words = caption.trim().split(/\s+/).length;
  return 2 + words / 3.3;
}

interface Glide {
  key: string;
  from: number;
  to: number;
}

/**
 * The clock and logic of a running tour, without any DOM (unit-tested): which step is on,
 * when it ends (a milestone, or reading time), the autopilot's input, and knob glides.
 */
export class TourRun {
  step = 0;
  /** Simulated seconds into the current step (the autopilot's clock). */
  t = 0;
  /** Real seconds into the current step (the reader's clock; frames may be slow). */
  read = 0;
  private reached = false;
  /** What the viewer answered to a question of this tour. */
  answer?: string;
  private glides: Glide[] = [];
  private tween = DEFAULT_TWEEN;

  constructor(
    readonly tour: Tour,
    /** The world's current knob values (to glide from). */
    private readonly current: (key: string) => KnobValue | undefined,
  ) {}

  get stepDef(): TourStep {
    return this.tour.steps[this.step];
  }

  get isLast(): boolean {
    return this.step === this.tour.steps.length - 1;
  }

  /** How long this step lasts if nothing happens earlier. */
  get duration(): number {
    const s = this.stepDef;
    if (s.until) return s.seconds ?? UNTIL_LIMIT;
    return Math.max(s.seconds ?? 0, readingTime(s.caption));
  }

  /** 0..1 through the current step, for the progress bar. */
  get progress(): number {
    if (this.reached) return 1;
    const s = this.stepDef;
    if (s.until) return Math.min(1, this.t / this.duration);
    const drive = s.seconds ? this.t / s.seconds : 1;
    return Math.min(1, drive, this.read / readingTime(s.caption));
  }

  /** Enters step `i`; returns the knob values to set at once (non-numbers, or no glide). */
  enter(i: number): KnobValues {
    this.step = Math.max(0, Math.min(this.tour.steps.length - 1, i));
    this.t = 0;
    this.read = 0;
    this.reached = false;
    const s = this.stepDef;
    this.tween = s.at !== undefined ? 0 : (s.tween ?? DEFAULT_TWEEN);
    const now: KnobValues = {};
    // A glide cut short by "Next" ends at its goal, or its knob would stay half way for good.
    for (const { key, to } of this.glides) if (!(key in (s.knobs ?? {}))) now[key] = to;
    this.glides = [];
    for (const [key, to] of Object.entries(s.knobs ?? {})) {
      const from = this.current(key);
      if (typeof to === "number" && typeof from === "number" && this.tween > 0 && from !== to) {
        this.glides.push({ key, from, to });
      } else now[key] = to;
    }
    return now;
  }

  /** Forgets the running glides, for a step back. */
  dropGlides(): void {
    this.glides = [];
  }

  /** Milestones the world reported this frame. */
  observe(ids: readonly string[]): void {
    const u = this.stepDef.until;
    if (u && ids.includes(u)) this.reached = true;
  }

  /**
   * Advances the clock. Returns the autopilot input, glided knob values to set this frame,
   * and whether the step is over (the caller then enters the next one; the last step waits).
   */
  tick(dt: number, realDt = dt): { autopilot: Autopilot; knobs?: KnobValues; done: boolean } {
    const s = this.stepDef;
    // The last frame of a turn only turns by what is left of it, however slow the frames are.
    const turning = s.until ? dt : Math.max(0, Math.min(dt, (s.seconds ?? 0) - this.t));
    this.t += dt;
    this.read += realDt;
    let knobs: KnobValues | undefined;
    if (this.glides.length) {
      const a = Math.min(1, this.t / this.tween);
      // Smoothstep: the morph starts and ends gently.
      const e = a * a * (3 - 2 * a);
      knobs = Object.fromEntries(this.glides.map((g) => [g.key, g.from + (g.to - g.from) * e]));
      if (a >= 1) this.glides = [];
    }
    // The autopilot drives until the milestone (or the time limit), else for `seconds`.
    const driving = s.until ? !this.reached && this.t < this.duration : turning > 0;
    const look = s.look ?? [0, 0, 0];
    const autopilot: Autopilot = driving
      ? {
          move: s.move ?? [0, 0, 0],
          look: [look[0] * turning, look[1] * turning, look[2] * turning],
          boost: s.boost ?? false,
        }
      : IDLE;
    // Only an answer ends a question.
    if (s.ask) return { autopilot, knobs, done: false };
    // A milestone ends the step once its caption has been on screen a moment.
    const done = s.until
      ? (this.reached && this.read > 2) || this.t >= this.duration
      : this.t >= (s.seconds ?? 0) && this.read >= readingTime(s.caption);
    return { autopilot, knobs, done: done && !this.isLast };
  }
}
