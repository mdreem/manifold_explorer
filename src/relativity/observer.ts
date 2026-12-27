import { type LightBoost, boostFrame } from "../math/boost";
import type { V3 } from "./worldline";

/** An observer moving through a scene at rest: velocity in units of c, in the scene's axes. */

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const plus = (a: V3, b: V3, s: number): V3 => [a[0] + s * b[0], a[1] + s * b[1], a[2] + s * b[2]];

export const gammaOf = (v: V3): number => 1 / Math.sqrt(1 - dot(v, v));

/** The frame of the scene: its time (last), and its three axes. */
const REST = [
  [0, 0, 0, 1],
  [1, 0, 0, 0],
  [0, 1, 0, 0],
  [0, 0, 1, 0],
];

/**
 * The direction, on board a ship that moves at `ship`, of a line that runs along `line` in the scene.
 * It is contracted along the ship's way, and so points further across it.
 */
export function lineAboard(ship: V3, line: V3): V3 {
  const g = gammaOf(ship);
  return plus(line, ship, (-g / (g + 1)) * dot(ship, line));
}

/** Three axes at right angles: right, up and back. */
export type Axes3 = readonly [V3, V3, V3];

/** Someone who moves through a scene, and how they hold their camera. */
export interface Observer {
  /** Their velocity along their own camera's axes. */
  readonly velocity: V3;
  readonly boost: LightBoost;
  /** The axes of their camera, in those of the ship's camera. */
  readonly turned: Axes3;
}

/**
 * Someone who passes a ship at `beta` along `direction`, with their camera held just like the
 * ship's, as seen on board. `ship` is the ship's velocity in the axes of its camera. Their speed is
 * the relativistic sum of the two, always below 1.
 *
 * Two boosts along different lines are not one boost but one boost and a rotation (Wigner's
 * rotation). So seen from the scene that camera is turned against the ship's, and without that
 * turn the light from straight ahead would not be the light that is straight ahead on board.
 */
export function passerBy(ship: V3, direction: V3, beta: number): Observer {
  const aboard = boostFrame(REST, ship, Math.hypot(...ship));
  const [e0, ...legs] = boostFrame(aboard, direction, beta);
  const u: V3 = [e0[0], e0[1], e0[2]];
  const gamma = e0[3];
  // Undoing a plain boost to the observer's velocity leaves the rotation.
  const turned = legs.map((e) => plus([e[0], e[1], e[2]], u, -e[3] / (gamma + 1)));
  const own = turned.map((axis) => dot(axis, u)) as unknown as V3;
  return {
    velocity: own.map((x) => x / gamma) as unknown as V3,
    boost: { u: own, gamma },
    turned: turned as unknown as Axes3,
  };
}

/** Doppler factor of light that the observer sees come from the unit direction `seen`. */
export const dopplerSeen = (v: V3, seen: V3): number => 1 / (gammaOf(v) * (1 - dot(v, seen)));

/** Aberration backwards: where at rest the light comes from that is seen from `seen`. */
export function restDirection(v: V3, seen: V3): V3 {
  const g = gammaOf(v);
  // The spatial part of the null vector (seen, −1), boosted back to the scene.
  const n = plus(seen, v, (g * g * dot(v, seen)) / (g + 1) - g);
  const l = Math.hypot(...n);
  return [n[0] / l, n[1] / l, n[2] / l];
}
