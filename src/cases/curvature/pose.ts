import { type Mat4, column, multiply } from "../../math/mat4";
import { type ScaledSpace, logFromOrigin, translationTo } from "../../math/space";
import type { Vec3 } from "../../shell/motion";

/** Curvature radius (m) at the ends of the dial, |κ| = 1. */
const RADIUS_AT_ONE = 4;

/** Curvature K (1/m²) for a dial value κ in −1..1: K = κ / RADIUS_AT_ONE². */
export function curvatureOf(kappa: number): number {
  return kappa / (RADIUS_AT_ONE * RADIUS_AT_ONE);
}

/**
 * Where the viewer is, in a form that every space shares: the tangent vector at the centre that
 * reaches them, in metres, and their rotation carried back to the centre.
 */
export interface CanonicalPose {
  readonly pos: Vec3;
  readonly rot: Mat4;
}

/** The pose as a frame of one space: slide the rotated frame out along the geodesic. */
export function frameFromPose({ space, unit }: ScaledSpace, { pos, rot }: CanonicalPose): Mat4 {
  return multiply(space.translation(pos[0] / unit, pos[1] / unit, pos[2] / unit), rot);
}

/** The inverse of frameFromPose. */
export function poseFromFrame({ space, unit }: ScaledSpace, frame: Mat4): CanonicalPose {
  const p = column(frame, 3);
  const pos = logFromOrigin(space, p).map((x) => x * unit) as Vec3;
  return { pos, rot: multiply(space.inverse(translationTo(space, p)), frame) };
}
