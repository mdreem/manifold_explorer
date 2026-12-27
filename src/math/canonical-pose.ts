import { type Mat4, column, identity, multiply } from "./mat4";
import { FLAT, type ScaledSpace, logFromOrigin, parseFrame, translationTo } from "./space";

/**
 * Where a viewer is, in a form that every space shares: the tangent vector at the centre that
 * reaches them, in metres, and their rotation carried back to the centre.
 *
 * It is also the right form to write down with few digits. The entries of a frame in H³ grow like
 * cosh of the distance d, and an error in them counts cosh d times over, so six digits describe
 * nothing any more from about d = 7. Here every number is a length or a cosine.
 */
export interface CanonicalPose {
  readonly pos: readonly [number, number, number];
  readonly rot: Mat4;
}

type Scaled = Pick<ScaledSpace, "space" | "unit">;

/** The pose as a frame of one space: slide the rotated frame out along the geodesic. */
export function frameFromPose({ space, unit }: Scaled, { pos, rot }: CanonicalPose): Mat4 {
  return multiply(space.translation(pos[0] / unit, pos[1] / unit, pos[2] / unit), rot);
}

/** The inverse of frameFromPose. */
export function poseFromFrame({ space, unit }: Scaled, frame: Mat4): CanonicalPose {
  const p = column(frame, 3);
  const [x, y, z] = logFromOrigin(space, p);
  return {
    pos: [x * unit, y * unit, z * unit],
    rot: multiply(space.inverse(translationTo(space, p)), frame),
  };
}

/** The pose as twelve numbers for a link: the place, then the right, up and back axes. */
export function poseNumbers({ pos, rot: r }: CanonicalPose): number[] {
  return [...pos, r[0], r[1], r[2], r[4], r[5], r[6], r[8], r[9], r[10]];
}

/** The inverse of poseNumbers, or undefined if the axes are no axes. */
export function parsePose(xs: readonly number[]): CanonicalPose | undefined {
  if (xs.length !== 12) return undefined;
  const given = identity();
  for (let i = 0; i < 3; i++) given.set(xs.slice(3 * i + 3, 3 * i + 6), 4 * i);
  const rot = parseFrame(FLAT, given);
  return rot && { pos: [xs[0], xs[1], xs[2]], rot };
}
