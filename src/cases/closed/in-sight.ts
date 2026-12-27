import { type Mat4, multiply, transformVec } from "../../math/mat4";
import { type Sight, sightTest } from "../../math/sight";
import type { Space } from "../../math/space";
import { vec4 } from "../../math/vec4";
import type { Cover } from "../../quotient/cover";
import { boostOf } from "../observer-boost";
import type { ClosedSim } from "./sim";

/** From this many metres on (as they would look in flat space), rods are drawn with fewer sides. */
const COARSE_METRES = 12;
/** No part of you is farther than this from your eyes, in metres. */
const FIGURE_METRES = 2;

/** You in one copy of the cell. */
export interface Image {
  readonly frame: Mat4;
  readonly brightness: number;
}

/** What to draw, in camera coordinates: the lattice of near and of far copies, and all of you. */
export interface InSight {
  readonly near: readonly Mat4[];
  readonly far: readonly Mat4[];
  readonly you: readonly Image[];
}

/** How far you see, in model units; everything in S³, where the group is finite. */
export function reachOf({ k, cell }: ClosedSim): number {
  const c = cell.quotient.space.curvature;
  return c === 1 ? Infinity : c === 0 ? k.reach * k.size : k.hReach;
}

/** 1 near the camera, falling smoothly to 0 for a figure `end` away (model units). */
function fadeOut(space: Space, frame: Mat4, end: number): number {
  const d = space.distanceFromOrigin(vec4(frame[12], frame[13], frame[14], frame[15]));
  const t = Math.min(1, Math.max(0, (end - d) / (0.6 * end)));
  return t * t * (3 - 2 * t);
}

/**
 * Finds the copies of the cell's things that the camera sees. All of the lattice in one copy lies
 * within `latticeRadius` of its middle (model units). Your figure's frame is at `you`.
 */
export function findInSight(
  sim: ClosedSim,
  cover: Cover,
  latticeRadius: number,
  you: Mat4,
  aspect: number,
): InSight {
  const { k, camera, cell } = sim;
  const { space, circumradius } = cell.quotient;
  const { unit } = cell;
  const reach = reachOf(sim);
  const figure = FIGURE_METRES / unit;
  const sight: Sight = {
    view: space.inverse(camera),
    distance: reach,
    fovY: (k.fov * Math.PI) / 180,
    aspect,
    boost: boostOf(k),
  };
  // In H³ most of the volume of a ball is near its surface, so every bit of search radius costs
  // dearly: search only as far as the lattice needs. You may be nearer the corner of a copy
  // than its lattice gets; then your copies fade out that much sooner.
  const all = circumradius + figure;
  const radius = space.curvature < 0 ? latticeRadius : all;
  // To the sides nothing may be missing: near a corner of your cell, a copy of you can be right ahead while
  // the middle of its cell is well outside the picture.
  const placed = cover.inSight(
    k.self ? { ...sight, distance: reach + radius - all } : sight,
    k.self ? all : radius,
  );
  const fromCentre = space.distanceFromOrigin(transformVec(camera, vec4(0, 0, 0, 1)));
  const lastFigure = reach - Math.max(0, fromCentre + figure - radius);
  const seen = (frames: Mat4[], ball: number): Mat4[] => {
    if (!Number.isFinite(reach)) return frames;
    const inSight = sightTest(space, sight, ball);
    return frames.filter((m) => inSight(m[12], m[13], m[14]));
  };
  const lattice = k.lattice ? seen(placed, latticeRadius) : [];
  const isFar = (m: Mat4): boolean => Math.hypot(m[12], m[13], m[14]) * unit > COARSE_METRES;
  // View · g · model is composed in f64: in H³ the entries of g grow like cosh(d), and an f32
  // product on the GPU would lose the copies far out.
  const figures = k.self
    ? seen(
        placed.map((v) => multiply(v, you)),
        figure,
      )
    : [];
  return {
    near: lattice.filter((m) => !isFar(m)),
    far: lattice.filter(isFar),
    you: figures.map((frame) => ({
      frame,
      brightness: lastFigure < reach ? fadeOut(space, frame, lastFigure) : 1,
    })),
  };
}
