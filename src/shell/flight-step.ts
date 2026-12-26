import { type Mat4, multiply } from "../math/mat4";
import * as S3 from "../math/s3";
import type { Space } from "../math/space";
import type { InputFrame } from "./input";
import { easeVelocity } from "./motion";

/**
 * Rotation from this frame's look input: yaw, pitch, roll in the frame's own axes. Rotations about
 * the origin are the same matrices in S³, E³ and H³, so this serves all three.
 */
export function applyLook<F extends Mat4>(frame: F, look: InputFrame["look"]): F {
  const [yaw, pitch, roll] = look;
  let f: Mat4 = frame;
  if (yaw) f = multiply(f, S3.axisRotation(2, 0, -yaw));
  if (pitch) f = multiply(f, S3.axisRotation(2, 1, -pitch));
  if (roll) f = multiply(f, S3.axisRotation(1, 0, roll));
  return f as F;
}

/**
 * One step of free flight: the velocity (right, up, forward in m/s, in the frame's own axes)
 * eases towards `target`, then the frame slides along that geodesic of `space`, whose unit of
 * length is `unit` metres. A frame at rest is returned as it is.
 */
export function flyStep(
  space: Space,
  unit: number,
  frame: Mat4,
  velocity: number[],
  target: readonly number[],
  h: number,
): Mat4 {
  easeVelocity(velocity, target, h);
  const [vr, vu, vf] = velocity;
  if (!vr && !vu && !vf) return frame;
  return multiply(frame, space.translation((vr * h) / unit, (vu * h) / unit, (-vf * h) / unit));
}
