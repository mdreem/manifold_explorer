/** Shares of the picture's width and height that it may be drawn at. Each step down halves the number of rays. */
export const SHARES = [1, 0.7, 0.5, 0.35, 0.25] as const;
/** The graphics card may take so long for a picture (ms): a screen with 120 pictures a second waits 8.3. */
const BUDGET = 7;
/** With less than this of the budget expected, one step up is worth it. */
const ROOM = 0.9;
/** So many readings in a row must agree: a single one may be a hiccup, and going up can wait longer. */
const DOWN_AFTER = 2;
const UP_AFTER = 8;

/**
 * How finely to draw while the view moves, so that pictures come in time: dynamic resolution, as in games. It is a
 * small feedback loop. Going down too often would show as flicker, so the steps are coarse and the
 * way up is slower than the way down (hysteresis).
 */
export class Pace {
  /** Index into SHARES. In the middle until something was measured. */
  level = 2;
  private slow = 0;
  private fast = 0;

  /** The graphics card took `ms` for a picture with new rays at `level`. Readings come a few pictures late. */
  took(ms: number, level: number): void {
    if (level !== this.level) {
      // The full picture of a view that came to rest says whether the next motion needs less than that.
      if (level === 0 && ms <= BUDGET) this.go(0);
      return;
    }
    this.slow = ms > BUDGET ? this.slow + 1 : 0;
    this.fast = level > 0 && this.expected(ms, level - 1) < ROOM * BUDGET ? this.fast + 1 : 0;
    if (this.slow >= DOWN_AFTER) {
      const enough = SHARES.findIndex((_, i) => i > level && this.expected(ms, i) <= BUDGET);
      this.go(enough < 0 ? SHARES.length - 1 : enough);
    } else if (this.fast >= UP_AFTER) this.go(level - 1);
  }

  /** What a picture would take at another level: as many times more as it has more pixels. */
  private expected(ms: number, level: number): number {
    return ms * (SHARES[level] / SHARES[this.level]) ** 2;
  }

  private go(level: number): void {
    this.level = level;
    this.slow = this.fast = 0;
  }
}
