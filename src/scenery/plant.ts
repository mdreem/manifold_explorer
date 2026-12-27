import type { Shadow } from "../ground/terrain";
import { type Mat4, column } from "../math/mat4";
import { type Planted, houseLook, stoneLook, treeLook } from "./look";

/** Room kept free round the middle of a house (m): half a house, and a bit of garden. */
const HOUSE_TO_HOUSE = 10;
const HOUSE_TO_TREE = 5.2;
const HOUSE_TO_START = 10;
/** A small world may have no free place left; then the last one tried has to do. */
const TRIES = 40;

export interface Plot {
  /** A random place on the ground, not too near the start. */
  place(): Mat4;
  /** Metres between two places. */
  distance(a: Mat4, b: Mat4): number;
}

function freePlace(plot: Plot, taken: readonly (readonly [Mat4, number])[]): Mat4 {
  let f = plot.place();
  for (let i = 0; i < TRIES; i++) {
    if (taken.every(([other, room]) => plot.distance(f, other) > room)) break;
    f = plot.place();
  }
  return f;
}

export function plantHouses(n: number, plot: Plot, start: Mat4, rnd: () => number): Planted[] {
  const taken: [Mat4, number][] = [[start, HOUSE_TO_START]];
  return Array.from({ length: n }, (_, i) => {
    const frame = freePlace(plot, taken);
    taken.push([frame, HOUSE_TO_HOUSE]);
    return { frame, look: houseLook(i, rnd) };
  });
}

export function plantTrees(
  n: number,
  plot: Plot,
  houses: readonly Planted[],
  rnd: () => number,
): Planted[] {
  const taken = houses.map((h) => [h.frame, HOUSE_TO_TREE] as const);
  return Array.from({ length: n }, () => ({
    frame: freePlace(plot, taken),
    look: treeLook(rnd),
  }));
}

/** Looks for stones that lie at `frames`. They have their own seed, so they change nothing else. */
export function layStones(frames: readonly Mat4[], rnd: () => number): Planted[] {
  return frames.map((frame) => ({ frame, look: stoneLook(rnd) }));
}

/** The lamps of the walking worlds are overhead, so a thing's shadow lies around its foot. */
export function shadowOf({ frame, look }: Planted): Shadow {
  const at = column(frame, 3);
  switch (look.kind) {
    case "tree":
      return { at, radius: 3.2 * look.scale, depth: 0.5 };
    case "house":
      return { at, radius: 5.8, depth: 0.5 };
    default:
      return { at, radius: 0.3 + 0.9 * look.scale, depth: 0.5 };
  }
}
