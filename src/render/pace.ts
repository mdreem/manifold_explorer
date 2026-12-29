/**
 * How many rays are followed where each pixel needs its own, compared with all of them: every pixel, every second one as
 * on a chessboard, one of four, one of sixteen. As in src/render/wgsl/sparse/coarse.wgsl.
 */
export const RAY_SHARES = [1, 1 / 2, 1 / 4, 1 / 16] as const;
/** The work of a picture at each level. Below the full one a world may also take steps half as long again. */
const WORK = RAY_SHARES.map((share, level) => (level ? share / 1.5 : 1));

/** What to aim at while the view moves. */
export interface Goal {
  /** The graphics card may take so long for a picture (ms). */
  readonly budget: number;
  /** The coarsest level allowed, however long it takes. */
  readonly coarsest: number;
}

/** With less than this share of the budget expected, one step up is worth it. */
const ROOM = 0.9;
/** So many readings in a row must agree: a single one may be a hiccup, and going up can wait longer. */
const DOWN_AFTER = 2;
const UP_AFTER = 8;

/**
 * How finely to draw while the view moves, so that pictures come in time, as dynamic resolution in games. It is a
 * small feedback loop. Going back and forth would show as flicker, so the steps are coarse and the
 * way up is slower than the way down (hysteresis).
 */
export class Pace {
  private at = 1;
  private slow = 0;
  private fast = 0;

  /** Index into RAY_SHARES. The second until something was measured. */
  level({ coarsest }: Goal): number {
    return Math.min(this.at, coarsest);
  }

  /** The graphics card took `ms` for a picture with new rays at `level`. Readings come a few pictures late. */
  took(ms: number, level: number, goal: Goal): void {
    const { budget, coarsest } = goal;
    this.at = this.level(goal);
    if (level !== this.at) {
      // The full picture of a view that came to rest says whether the next motion needs less than that.
      if (level === 0 && ms <= budget) this.go(0);
      return;
    }
    const expected = (other: number) => (ms * WORK[other]) / WORK[level];
    this.slow = ms > budget && level < coarsest ? this.slow + 1 : 0;
    this.fast = level > 0 && expected(level - 1) < ROOM * budget ? this.fast + 1 : 0;
    if (this.slow >= DOWN_AFTER) {
      let next = level + 1;
      while (next < coarsest && expected(next) > budget) next++;
      this.go(next);
    } else if (this.fast >= UP_AFTER) this.go(level - 1);
  }

  private go(level: number): void {
    this.at = level;
    this.slow = this.fast = 0;
  }
}
