import { boostFrame } from "../math/boost";
import type { V3 } from "./worldline";

/** An observer moving through a scene at rest: velocity in units of c, in the scene's axes. */

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const plus = (a: V3, b: V3, s: number): V3 => [a[0] + s * b[0], a[1] + s * b[1], a[2] + s * b[2]];

export const gammaOf = (v: V3): number => 1 / Math.sqrt(1 - dot(v, v));

/**
 * The velocity of someone who passes at `beta` along `direction`, as measured aboard a ship that
 * itself moves at `ship`: the relativistic sum of the two, always below 1.
 */
export function addVelocity(ship: V3, direction: V3, beta: number): V3 {
  const rest = [
    [0, 0, 0, 1],
    [1, 0, 0, 0],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
  ];
  const [u] = boostFrame(boostFrame(rest, ship, Math.hypot(...ship)), direction, beta);
  return [u[0] / u[3], u[1] / u[3], u[2] / u[3]];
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
