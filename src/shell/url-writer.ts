/** What the writer needs of the browser; a fake in tests. */
export interface UrlWriterEnv {
  now(): number;
  replace(hash: string): void;
  push(hash: string): void;
  setTimeout(fn: () => void, ms: number): number;
  clearTimeout(id: number): void;
}

/** Safari throws beyond its limit; a missed address must not stop what the viewer asked for. */
function attempt(write: () => void): void {
  try {
    write();
  } catch (e) {
    console.warn("The address could not be written:", e);
  }
}

const browser: UrlWriterEnv = {
  now: () => performance.now(),
  replace: (hash) => attempt(() => history.replaceState(null, "", hash)),
  // The same view again is no new step for the Back button.
  push: (hash) => {
    if (hash !== location.hash) attempt(() => history.pushState(null, "", hash));
  },
  setTimeout: (fn, ms) => window.setTimeout(fn, ms),
  clearTimeout: (id) => window.clearTimeout(id),
};

/**
 * Writes the state's link to the address bar, at a bounded rate.
 *
 * A slider drag or a tour's glide changes the state on every frame, and browsers limit
 * history.replaceState: Safari throws a SecurityError after 100 calls in 30 seconds, Chromium
 * drops calls. So a replace is throttled: the first goes out at once, later ones are gathered
 * into one write per `interval` (leading and trailing edge), and the link is asked for only when
 * it is written, so that write always carries the latest state. 400 ms gives at most 76 writes
 * in 30 seconds. A push (a new history entry, which the user asked for) is never delayed.
 */
export class UrlWriter {
  private last = -Infinity;
  private timer: number | undefined;
  private pending: (() => string | undefined) | undefined;

  constructor(
    private readonly interval = 400,
    private readonly env: UrlWriterEnv = browser,
  ) {}

  /** Replace the current entry's link by `hash()`, now or within `interval`. */
  replace(hash: () => string | undefined): void {
    this.pending = hash;
    if (this.timer !== undefined) return;
    const wait = this.last + this.interval - this.env.now();
    if (wait <= 0) this.flush();
    else this.timer = this.env.setTimeout(() => this.flush(), wait);
  }

  /** Replace the link at once, for a single change. A replace that was waiting is dropped. */
  replaceNow(hash: string): void {
    this.cancel();
    this.last = this.env.now();
    this.env.replace(hash);
  }

  /** Add a history entry, at once. A replace that was waiting is dropped: this link is newer. */
  push(hash: string): void {
    this.cancel();
    this.last = this.env.now();
    this.env.push(hash);
  }

  /** Write a waiting link now (before the page is left, or the entry changes). */
  flush(): void {
    const hash = this.pending?.();
    this.cancel();
    if (hash === undefined) return;
    this.last = this.env.now();
    this.env.replace(hash);
  }

  /** Forget a waiting link (the state it belongs to is gone). */
  cancel(): void {
    if (this.timer !== undefined) this.env.clearTimeout(this.timer);
    this.timer = undefined;
    this.pending = undefined;
  }
}
