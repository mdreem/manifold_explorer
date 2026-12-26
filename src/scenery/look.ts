import type { Mat4 } from "../math/mat4";
import type { KnobDef } from "../shell/case";
import { HOUSES } from "./house";
import { SPECIES } from "./tree";

/** Generated trees and houses, for every world that has some. */
export const SCENERY_KNOB = {
  kind: "select",
  key: "scenery",
  basic: true,
  hint: "Realistic: trees and houses grown by a generator, with photographed leaves and bark. Simple: plain cones and boxes, for slower GPUs.",
  label: "Trees and houses",
  options: { Realistic: "realistic", Simple: "simple" },
  default: "realistic",
} as const satisfies KnobDef;

/** What sets one tree or house apart from the others; it keeps this look for good. */
export interface Look {
  readonly kind: "tree" | "house";
  readonly variant: number;
  readonly tint: readonly [number, number, number];
  readonly scale: number;
}

/** A tree or house and where it stands. */
export interface Planted {
  readonly frame: Mat4;
  readonly look: Look;
}

/** Two individuals of every species: enough that neighbours seldom look alike. */
export const TREES = Object.values(SPECIES).flatMap((s, i) =>
  [1, 2].map((k) => ({ species: s, seed: 10 * i + k })),
);
export const HOUSE_STYLES = Object.values(HOUSES);

/** Paints for plaster and boards: whites, creams, and the reds and blues of northern houses. */
const PAINTS = [
  [1, 0.98, 0.94],
  [1, 0.9, 0.7],
  [0.96, 0.8, 0.66],
  [0.8, 0.88, 0.92],
  [0.66, 0.26, 0.2],
  [0.55, 0.68, 0.76],
] as const;
/** Style that takes the strong colours too; plaster keeps to the light ones. */
const BOARDED = Object.keys(HOUSES).indexOf("boarded");

export function treeLook(rnd: () => number): Look {
  const warm = rnd() - 0.5;
  const light = 0.92 + 0.2 * rnd();
  return {
    kind: "tree",
    variant: Math.floor(rnd() * TREES.length),
    tint: [light * (1 + 0.22 * warm), light, light * (1 - 0.15 * warm)],
    scale: 0.78 + 0.4 * rnd(),
  };
}

/** House i of a world: all styles take turns, so even a small world shows several. */
export function houseLook(i: number, rnd: () => number): Look {
  const variant = i % HOUSE_STYLES.length;
  const paints = variant === BOARDED ? PAINTS.length : 4;
  return { kind: "house", variant, tint: PAINTS[Math.floor(rnd() * paints)], scale: 1 };
}
