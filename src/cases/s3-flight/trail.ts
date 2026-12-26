import * as S3 from "../../math/s3";

/** The ship leaves a crumb every so many metres, this far below its line of flight. */
const SPACING = 0.35;
const BELOW = 0.4;
/** Only so many crumbs are kept; from then on each new one replaces the oldest. */
export const TRAIL_CAPACITY = 4000;

/** The markers a ship leaves behind, as frames in S³. */
export class Trail {
  private readonly frames: S3.S3Isometry[] = [];
  private _dropped = 0;
  private last?: S3.S3Point;

  /** How many crumbs were dropped in all. Crumb n is in place n mod TRAIL_CAPACITY. */
  get dropped(): number {
    return this._dropped;
  }

  /** The crumb in a place. */
  at(place: number): S3.S3Isometry {
    return this.frames[place];
  }

  /** Drops a crumb if the ship has flown far enough since the last one. R in metres. */
  follow(ship: S3.S3Isometry, R: number): void {
    const pos = S3.framePosition(ship);
    if (this.last && S3.distance(pos, this.last) < SPACING / R) return;
    this.last = pos;
    // Not on the line of flight: every point of S³ lies opposite some crumb we left, and a crumb
    // seen from exactly its antipode fills the whole sky.
    const down = S3.translation(S3.tangentAtOrigin(0, -BELOW / R, 0));
    this.frames[this._dropped++ % TRAIL_CAPACITY] = S3.compose(ship, down);
  }
}
