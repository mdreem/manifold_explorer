import type { Case, CaseContext, CaseEntry, KnobValues } from "./case";
import { isPosable } from "./case";
import type { InputFrame } from "./input";
import { decodePose } from "./url-state";

export const IDLE_INPUT: InputFrame = {
  move: [0, 0, 0],
  look: [0, 0, 0],
  boost: false,
  actions: new Set(),
  pointerLocked: false,
};

export interface Running {
  readonly entry: CaseEntry;
  readonly instance: Case;
  readonly values: KnobValues;
}

/** The host's state machine: idle → loading(gen) → ready | failed; a newer load supersedes. */
export type HostState =
  | { readonly kind: "idle" }
  | { readonly kind: "loading"; readonly gen: number; readonly entry: CaseEntry }
  | { readonly kind: "ready"; readonly running: Running }
  | { readonly kind: "failed"; readonly entry: CaseEntry; readonly error: unknown };

export type LoadResult =
  | {
      readonly kind: "ready";
      readonly running: Running;
      /** The case that was running before, already disposed. */
      readonly previous?: Running;
      /** False when a pose was given and the case refused it. */
      readonly poseOk: boolean;
    }
  | { readonly kind: "superseded" }
  | { readonly kind: "failed"; readonly error: unknown };

/**
 * Loads, warms up and swaps cases. It knows nothing about the DOM, the panel or the URL, so
 * switching is unit-tested with fake cases.
 *
 * "Latest wins": every load takes the next generation number, and a load only takes effect if
 * no later one started while its case was loading. The running case keeps running meanwhile,
 * and stays if the new one fails.
 */
export class CaseHost {
  private gen = 0;
  private _state: HostState = { kind: "idle" };
  private _running?: Running;

  constructor(
    private readonly context: CaseContext,
    /** Resolves after the next animation frame (lets a loading veil paint). */
    private readonly nextFrame: () => Promise<unknown>,
  ) {}

  get state(): HostState {
    return this._state;
  }

  get running(): Running | undefined {
    return this._running;
  }

  /**
   * Loads `entry`. `values` picks the knob values once the case's knob list is known. A pose
   * (as written in a link) is applied right after the warm-up update, when the world exists.
   */
  async load(
    entry: CaseEntry,
    values: (instance: Case) => KnobValues,
    pose?: string,
  ): Promise<LoadResult> {
    const gen = ++this.gen;
    this._state = { kind: "loading", gen, entry };
    let instance: Case | undefined;
    const stale = (): boolean => gen !== this.gen;
    try {
      instance = await entry.create();
      if (stale()) return this.drop(instance);
      const v = values(instance);
      await instance.init(this.context);
      if (stale()) return this.drop(instance);
      // Build the world now, behind the loading veil, rather than in the first visible frame.
      await this.nextFrame();
      if (stale()) return this.drop(instance);
      instance.update(0, IDLE_INPUT, v);
      let poseOk = true;
      if (pose !== undefined) {
        const body = isPosable(instance) ? decodePose(pose, instance.poseVersion) : undefined;
        poseOk = body !== undefined && isPosable(instance) && instance.setPose(body);
      }
      const previous = this._running;
      previous?.instance.dispose();
      const running: Running = { entry, instance, values: v };
      this._running = running;
      this._state = { kind: "ready", running };
      return { kind: "ready", running, previous, poseOk };
    } catch (error) {
      instance?.dispose();
      if (stale()) return { kind: "superseded" };
      this._state = this._running
        ? { kind: "ready", running: this._running }
        : { kind: "failed", entry, error };
      return { kind: "failed", error };
    }
  }

  /** Disposes the running case and cancels any load in flight (closing a pane). */
  unload(): void {
    this.gen++;
    this._running?.instance.dispose();
    this._running = undefined;
    this._state = { kind: "idle" };
  }

  private drop(instance: Case): LoadResult {
    instance.dispose();
    return { kind: "superseded" };
  }
}
