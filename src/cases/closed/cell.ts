import { type Mat4, transformVec } from "../../math/mat4";
import { rotationTowards } from "../../math/space";
import { vec4 } from "../../math/vec4";
import { type Quotient, buildQuotient } from "../../quotient/quotients";
import type { ClosedKnobs } from "./knobs";

/** The way from the middle of the cell to the middle of a face. */
export interface Spoke {
  /** The rotation of the x-axis to it, and its length in model units. */
  readonly model: Mat4;
  readonly length: number;
  /** The two faces of a glued pair share it. */
  readonly pair: number;
}

/** One cell, whose faces are glued to each other: all there is of a closed universe. */
export interface Cell {
  readonly quotient: Quotient;
  /** Metres per model unit: the curvature radius in S³ and H³, 1 in E³. */
  readonly unit: number;
  /** One per face (two for the only face of L(2,1)). They join into one network across the copies of the cell. */
  readonly spokes: readonly Spoke[];
  /** Distance from the middle to the nearest face, in model units. */
  readonly inradius: number;
}

/** The knobs that the cell depends on. */
export const CELL_KEYS = [
  "space",
  "R",
  "RH",
  "size",
  "p",
] as const satisfies readonly (keyof ClosedKnobs)[];

export function buildCell({ space: id, R, RH, size, p }: ClosedKnobs): Cell {
  const quotient = buildQuotient(id, { size, p });
  const { space, faces } = quotient;
  const origin = vec4(0, 0, 0, 1);
  const spokes = faces.flatMap(({ pairing, pair }): Spoke[] => {
    // The pairing carries a face's middle to its partner's, so the middle of the next cell lies as
    // far beyond the face as the middle of this one before it.
    const beyond = transformVec(space.inverse(pairing), origin);
    if (space.curvature > 0 && beyond[3] < -1 + 1e-9) {
      // L(2,1): the only other cell is the opposite half of S³, all round. Any straight line leads to its
      // middle; the one along the axis leaves the cell on one side and comes back in on the other.
      return [1, -1].map((side) => ({
        model: rotationTowards([0, 0, side]),
        length: Math.PI / 2,
        pair,
      }));
    }
    const middle = space.midpoint(origin, beyond);
    return [
      {
        model: rotationTowards([middle[0], middle[1], middle[2]]),
        length: space.distanceFromOrigin(middle),
        pair,
      },
    ];
  });
  return {
    quotient,
    unit: space.curvature === 0 ? 1 : space.curvature === 1 ? R : RH,
    spokes,
    inradius: Math.min(...spokes.map((s) => s.length)),
  };
}
