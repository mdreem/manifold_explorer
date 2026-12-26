import { type Mat4, identity, multiply } from "../../math/mat4";
import { type Sight, sightTest } from "../../math/sight";
import type { Space } from "../../math/space";
import type { PlacedCopy } from "./world";

/** Where a thing is in one copy of the world, in camera coordinates. */
export interface Placement {
  readonly frame: Mat4;
  readonly brightness: number;
}

/** Finds the copies of the world's things that the camera sees. */
export class InSight {
  /** Only the last column is in use. */
  private readonly foot = identity();
  /** Matrices that are used again for every picture. */
  private readonly frames: Mat4[] = [];
  private used = 0;
  private tests = new Map<number, (m: Mat4) => boolean>();
  private space!: Space;
  private sight!: Sight;
  private copies: readonly PlacedCopy[] = [];

  /** Starts a picture. The places found for the last one are no longer valid. */
  begin(space: Space, sight: Sight, copies: readonly PlacedCopy[]): void {
    this.space = space;
    this.sight = sight;
    this.copies = copies;
    this.used = 0;
    this.tests.clear();
  }

  /** The copies of the world whose middle is within `radius` (units) of what is in sight. */
  copiesWithin(radius: number): readonly PlacedCopy[] {
    const seen = this.within(radius);
    return this.copies.filter((c) => seen(c.m));
  }

  /**
   * The places of a thing of this radius in all copies in which it is in sight. Most are not, so
   * this looks at where the thing stands before it works out the whole matrix.
   */
  placesOf(frame: Mat4, radius: number): Placement[] {
    const seen = this.within(radius);
    const { foot } = this;
    const out: Placement[] = [];
    // View · g is composed in f64 once per copy, and then · model per thing, also in f64.
    for (const { m, brightness } of this.copies) {
      for (let row = 0; row < 3; row++)
        foot[12 + row] =
          m[row] * frame[12] +
          m[4 + row] * frame[13] +
          m[8 + row] * frame[14] +
          m[12 + row] * frame[15];
      if (!seen(foot)) continue;
      const to = (this.frames[this.used++] ??= identity());
      out.push({ frame: multiply(m, frame, to), brightness });
    }
    return out;
  }

  private within(radius: number): (m: Mat4) => boolean {
    let seen = this.tests.get(radius);
    if (!seen) {
      const test = sightTest(this.space, this.sight, radius);
      seen = (m) => test(m[12], m[13], m[14]);
      this.tests.set(radius, seen);
    }
    return seen;
  }
}
