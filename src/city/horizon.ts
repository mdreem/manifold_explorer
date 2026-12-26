import type { V3 } from "../relativity/worldline";
import { CORNERS, LOT, ROWS, TOWER, eavesHeight } from "./building";
import type { Block } from "./plan";
import { BLOCK } from "./street";

/**
 * What the buildings hide. In a street nearly all of the city is behind the nearest houses, and
 * drawing it anyway is most of the work for a fast observer, who sees far more than the part ahead.
 *
 * Whether one thing hides another does not depend on how fast you go: a light ray that ends at a
 * wall never reaches your place, and a boost only changes from where on the sky the other rays
 * seem to come. So this works with straight lines in the city at rest, for every speed.
 *
 * The method is the occlusion horizon (Downs, Möller and Séquin 2001): going outwards from the
 * eye, it keeps for every compass direction the slope up to which the buildings so far block the
 * view. What stays below that line is hidden.
 */

/** An upright box on the ground, from its lower to its upper corner in x and z, `top` high. */
export interface Box {
  readonly x0: number;
  readonly z0: number;
  readonly x1: number;
  readonly z1: number;
  readonly top: number;
}

export const boxRound = (x: number, z: number, half: number, top: number): Box => ({
  x0: x - half,
  z0: z - half,
  x1: x + half,
  z1: z + half,
  top,
});

/** Compass directions. A gap narrower than one of them (0.35 m at 230 m) still counts as open. */
const BINS = 4096;
const BIN = (2 * Math.PI) / BINS;
/** One over cosine and sine of the edges of the bins: the way to go per metre in x and in z. */
const PER_X = Float64Array.from({ length: BINS }, (_, i) => 1 / Math.cos(i * BIN));
const PER_Z = Float64Array.from({ length: BINS }, (_, i) => 1 / Math.sin(i * BIN));

export class Horizon {
  /** For the directions from i to i + 1, the slope below which nothing is seen. */
  private readonly slope = new Float64Array(BINS).fill(-Infinity);

  constructor(private readonly eye: V3) {}

  /** How far away the nearest and the farthest point of a box are, over the ground. */
  near({ x0, z0, x1, z1 }: Box): number {
    const [x, , z] = this.eye;
    return Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
  }
  far({ x0, z0, x1, z1 }: Box): number {
    const [x, , z] = this.eye;
    return Math.hypot(Math.max(x - x0, x1 - x), Math.max(z - z0, z1 - z));
  }

  /** The directions in which a box is seen, in bins; undefined if the eye is above or in it. */
  private span(b: Box): [number, number] | undefined {
    if (this.near(b) < 1e-6) return undefined;
    const [ex, , ez] = this.eye;
    const [cx, cz] = [(b.x0 + b.x1) / 2 - ex, (b.z0 + b.z1) / 2 - ez];
    let from = 0;
    let to = 0;
    for (const x of [b.x0 - ex, b.x1 - ex])
      for (const z of [b.z0 - ez, b.z1 - ez]) {
        // Angle from the box's middle, which is less than half a turn.
        const a = Math.atan2(cx * z - cz * x, cx * x + cz * z);
        from = Math.min(from, a);
        to = Math.max(to, a);
      }
    const middle = Math.atan2(cz, cx) + 2 * Math.PI;
    return [(middle + from) / BIN, (middle + to) / BIN];
  }

  /** Whether nothing of what the box holds can be seen past the solids added so far. */
  hides(b: Box): boolean {
    const span = this.span(b);
    if (!span) return false;
    const up = b.top - this.eye[1];
    const slope = up / (up > 0 ? this.near(b) : this.far(b));
    for (let i = Math.floor(span[0]); i <= span[1]; i++)
      if (this.slope[i % BINS] < slope) return false;
    return true;
  }

  /** Adds something solid from the ground to its top. What is asked for later must be behind it. */
  add(b: Box): void {
    const span = this.span(b);
    if (!span) return;
    const [ex, ey, ez] = this.eye;
    const up = b.top - ey;
    // Slope at which the ray in the direction of a bin's edge just clears the box. It has to clear
    // the near side of a box higher than the eye, and the far side of a lower one.
    const [x0, x1, z0, z1] = [b.x0 - ex, b.x1 - ex, b.z0 - ez, b.z1 - ez];
    const clears = (i: number): number => {
      const x = PER_X[i % BINS];
      const z = PER_Z[i % BINS];
      return up > 0
        ? up / Math.max(x > 0 ? x0 * x : x1 * x, z > 0 ? z0 * z : z1 * z)
        : // Between two edges it may be nearer by a hair.
          up / (Math.min(x > 0 ? x1 * x : x0 * x, z > 0 ? z1 * z : z0 * z) * (1 - 1e-5));
    };
    const first = Math.ceil(span[0] + 1e-9);
    const last = Math.floor(span[1] - 1e-9);
    if (first >= last) return;
    // Only directions that it covers from edge to edge.
    for (let i = first, before = clears(first); i < last; i++) {
      const after = clears(i + 1);
      const k = i % BINS;
      this.slope[k] = Math.max(this.slope[k], Math.min(before, after));
      before = after;
    }
  }
}

/** Something that may be hidden, and the parts of it that hide what is behind. */
export interface Standing {
  readonly box: Box;
  readonly solids: readonly Box[];
}

/**
 * Those of the things that can be seen from the eye past the others. The test may keep a hidden
 * thing, but never drops one that shows.
 */
export function unhidden<T extends Standing>(eye: V3, things: readonly T[]): T[] {
  const horizon = new Horizon(eye);
  const order = things
    .map((thing) => ({ thing, near: horizon.near(thing.box) }))
    .sort((a, b) => a.near - b.near);
  // A solid counts from the distance on at which all of it is nearer than what is asked for. What
  // is hidden need not be added: whatever it hides is hidden already.
  const waiting: { solid: Box; far: number }[] = [];
  const out: T[] = [];
  for (const { thing, near } of order) {
    while (waiting.length > 0 && waiting[waiting.length - 1].far <= near)
      horizon.add(waiting.pop()!.solid);
    if (horizon.hides(thing.box)) continue;
    out.push(thing);
    if (thing.solids.length === 0) continue;
    for (const solid of thing.solids) {
      const far = horizon.far(solid);
      let at = waiting.length;
      while (at > 0 && waiting[at - 1].far < far) at--;
      waiting.splice(at, 0, { solid, far });
    }
  }
  return out;
}

/** Windows and doors lie this far back in the walls (m). */
const REVEALED = 0.2;
const STYLES = [...ROWS, ...CORNERS];

/**
 * The parts of a block that nothing shows through. Houses stand wall to wall all round it, so up
 * to the lowest eaves the whole block is as good as solid to anyone outside.
 */
export function solidsOf(b: Block): Box[] {
  const [x, z] = b.centre;
  if (b.tower) {
    const half = TOWER.side / 2 - REVEALED;
    return [
      boxRound(x, z, half, TOWER.setback * TOWER.storey),
      boxRound(x, z, half - TOWER.step, TOWER.storeys * TOWER.storey),
    ];
  }
  if (b.buildings.length === 0) return [];
  const walls = b.buildings.map((h) => eavesHeight(STYLES[h.style]));
  return [
    boxRound(x, z, BLOCK - REVEALED, Math.min(...walls)),
    ...b.buildings.map((h, i) => boxRound(h.at[0], h.at[1], LOT / 2 - REVEALED, walls[i])),
  ];
}
