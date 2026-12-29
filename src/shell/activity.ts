/**
 * What the app is doing with the world on screen. Always exactly one of these:
 * - `exploring`: the viewer is in control.
 * - `drifting`: attract mode. On a first visit, until the viewer does anything, a slow autopilot
 *   drifts through the opening world, so the effect is already visible behind the intro card.
 * - `touring`: a guided tour steers.
 * - `benchmark`: the fixed view for measuring, until the viewer moves.
 */
export type Activity = "exploring" | "drifting" | "touring" | "benchmark";

/** What can end an activity or begin another. */
export type Happening =
  /** A first visit begins. */
  | "firstVisit"
  /** The viewer did something, if only turned a knob. */
  | "touch"
  /** The viewer wants the controls: moved during a tour, restarted, or pressed "I'll take over". */
  | "takeOver"
  /** The viewer's own movement, in this frame. */
  | "move"
  /** The viewer chose another world, view or link, which is now being opened. */
  | "open"
  /** A world or view has been opened. */
  | "opened"
  /** A tour begins, in its world. */
  | "tour"
  /** The viewer closed a tour at its end. */
  | "finish"
  /** The benchmark view was asked for. */
  | "benchmark";

/** The whole machine. A happening that an activity does not list leaves it as it is. */
const NEXT: Record<Activity, Partial<Record<Happening, Activity>>> = {
  exploring: { firstVisit: "drifting", tour: "touring", benchmark: "benchmark" },
  drifting: {
    touch: "exploring",
    takeOver: "exploring",
    open: "exploring",
    tour: "touring",
    benchmark: "benchmark",
  },
  touring: {
    takeOver: "exploring",
    open: "exploring",
    finish: "exploring",
    benchmark: "benchmark",
  },
  benchmark: { move: "exploring", opened: "exploring", tour: "touring" },
};

/** One step of the machine, as told to whoever has to act on it. */
export interface Transition {
  readonly from: Activity;
  readonly to: Activity;
  readonly by: Happening;
}

/**
 * The one place that knows the current activity. The rest of the shell reports what happens and
 * asks `is`; what has to be done on a change is done in `onChange`, whatever caused it.
 */
export class ActivityMachine {
  private now: Activity = "exploring";

  constructor(private readonly onChange: (t: Transition) => void) {}

  is(activity: Activity): boolean {
    return this.now === activity;
  }

  happened(by: Happening): void {
    const from = this.now;
    const to = NEXT[from][by];
    if (to === undefined) return;
    this.now = to;
    this.onChange({ from, to, by });
  }
}
