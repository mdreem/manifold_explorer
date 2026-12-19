import * as S3 from "../../math/s3";
import type { InputFrame } from "../../shell/input";

/** Rotation from this frame's look input: yaw, pitch, roll in the frame's own axes. */
export function applyLook(f: S3.S3Isometry, look: InputFrame["look"]): S3.S3Isometry {
  const [yaw, pitch, roll] = look;
  if (yaw) f = S3.compose(f, S3.axisRotation(2, 0, -yaw));
  if (pitch) f = S3.compose(f, S3.axisRotation(2, 1, -pitch));
  if (roll) f = S3.compose(f, S3.axisRotation(1, 0, roll));
  return f;
}

/**
 * One fixed step of free flight: the velocity (right, up, forward in m/s, in the frame's own
 * axes) eases towards `target`, then the frame slides along that tangent. Lengths are
 * divided by R, because the math works on the unit sphere.
 */
export function flyStep(
  f: S3.S3Isometry,
  velocity: number[],
  target: readonly number[],
  R: number,
  h: number,
): S3.S3Isometry {
  const a = 1 - Math.exp(-6 * h);
  for (let i = 0; i < 3; i++) velocity[i] += (target[i] - velocity[i]) * a;
  const [vr, vu, vf] = velocity;
  if (!vr && !vu && !vf) return f;
  return S3.compose(
    f,
    S3.translation(S3.tangentAtOrigin((vr * h) / R, (vu * h) / R, (-vf * h) / R)),
  );
}
