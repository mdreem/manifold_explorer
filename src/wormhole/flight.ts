import { boostFrame } from "../math/boost";
import { gammaOf, passerBy } from "../relativity/observer";
import type { V3 } from "../relativity/worldline";
import { type Shape, type Ship, move } from "./geometry";

/**
 * Real flight, in units where light goes one unit of length per unit of time. Nothing pulls on the
 * ship, because clocks run at the same rate everywhere: without thrust it follows a straight line of
 * the curved space at an even speed. Its axes are those of its camera as somebody at rest would hold
 * them, and the camera itself is that frame boosted to the ship's velocity. Both are carried
 * along without turning (parallel transport), so on the way the velocity keeps its parts along the axes.
 */
export interface Flight {
  readonly ship: Ship;
  /** Velocity against somebody at rest there, along the ship's right, up and back. */
  readonly velocity: V3;
}

/** The engine cuts out here. Beyond, the picture has nothing new, and its numbers get too large. */
export const TOP_GAMMA = 100;

const AT_REST: V3 = [0, 0, 0];

/** The camera's 4-velocity and axes, each as (picture x, y, z; t). */
export function cameraOf({ ship, velocity }: Flight): Float64Array[] {
  const rest = [[0, 0, 0, 1], ...ship.axes.map((a) => [...a, 0])];
  return boostFrame(rest, velocity, Math.hypot(...velocity));
}

/**
 * The flight after a push along `way` (right, up, back on board) that changes the speed by this
 * rapidity, as measured on board: proper acceleration × the ship's own time. A push across the
 * flight also turns the ship a little against the stars (Thomas precession). No push takes it
 * past TOP_GAMMA, but one that slows it down always works.
 */
export function push({ ship, velocity }: Flight, way: V3, rapidity: number): Flight {
  if (!(Math.hypot(...way) > 0) || !rapidity) return { ship, velocity };
  const after = passerBy(velocity, way, Math.tanh(rapidity));
  if (after.boost.gamma > Math.max(TOP_GAMMA, gammaOf(velocity))) return { ship, velocity };
  const [r, u, b] = ship.axes;
  const axes = after.turned.map((t) =>
    [0, 1, 2].map((i) => t[0] * r[i] + t[1] * u[i] + t[2] * b[i]),
  ) as Ship["axes"];
  return { ship: { ...ship, axes }, velocity: after.velocity };
}

/** The flight after some of the ship's own time without thrust. */
export function coast(s: Shape, { ship, velocity }: Flight, time: number): Flight {
  const speed = Math.hypot(...velocity);
  if (!(speed > 1e-9)) return { ship, velocity: AT_REST };
  const [r, u, b] = ship.axes;
  const way = [0, 1, 2].map(
    (i) => (velocity[0] * r[i] + velocity[1] * u[i] + velocity[2] * b[i]) / speed,
  ) as [number, number, number];
  // The ship's clock runs γ times slower than those it passes, so it gets γ times as far.
  return { ship: move(s, ship, way, speed * gammaOf(velocity) * time), velocity };
}

/** Constant thrust for some of the ship's own time. The error falls with the cube of the time. */
export function fly(s: Shape, f: Flight, way: V3, acceleration: number, time: number): Flight {
  const half = (acceleration * Math.hypot(...way) * time) / 2;
  return push(coast(s, push(f, way, half), time), way, half);
}

/** The same velocity along other axes, after the ship has turned to them. */
export function turnTo({ ship, velocity }: Flight, axes: Ship["axes"]): Flight {
  const along = [0, 1, 2].map((i) => ship.axes.reduce((sum, a, j) => sum + velocity[j] * a[i], 0));
  return {
    ship: { ...ship, axes },
    velocity: axes.map((a) => a[0] * along[0] + a[1] * along[1] + a[2] * along[2]) as unknown as V3,
  };
}
