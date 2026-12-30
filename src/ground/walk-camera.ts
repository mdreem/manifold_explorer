import { EYE_POINT, partTransforms } from "../character/character";
import type { Avatar } from "../character/gait";
import { type Mat4, multiply } from "../math/mat4";
import * as S3 from "../math/s3";
import type { WalkPlace } from "./walk";

/** Height of the eyes (m). */
export const EYE_HEIGHT = 1.6;
/** The camera keeps this far above the ground (m), unless it comes this close to you. */
const CLEARANCE = 0.4;
const CLOSEST = 0.6;
/** With this pitch the first-person camera looks straight ahead. */
export const LEVEL = 0.35;

/** Tells where the eyes of the player's figure are: metres right of, above and behind its feet. */
export interface Eyes {
  eye(motion: Avatar["motion"]): readonly [number, number, number];
}

type Place<P extends { h: number }> = Pick<WalkPlace<P>, "ground" | "unit">;

const moved = <P extends { h: number }>(
  { ground, unit }: Place<P>,
  frame: Mat4,
  [x, y, z]: readonly number[],
): Mat4 => multiply(frame, ground.space.translation(x / unit, y / unit, z / unit));

const nod = (frame: Mat4, pitch: number): Mat4 => multiply(frame, S3.axisRotation(2, 1, pitch));

/**
 * The first-person camera of a body: at the eyes of the realistic figure, or else of the simple
 * one. It rides on the head, so steps bob it.
 */
export function eyeCamera<P extends { h: number }>(
  place: Place<P>,
  body: Mat4,
  pitch: number,
  { pose, motion }: Avatar,
  realistic: Eyes | undefined,
): Mat4 {
  // The recorded walk moves the head; the view follows its place but not its turning.
  if (realistic) return nod(moved(place, body, realistic.eye(motion)), pitch - LEVEL);
  const head = multiply(body, partTransforms(pose, place.unit, place.ground.space).head);
  return nod(moved(place, head, EYE_POINT), pitch - LEVEL);
}

/** The camera behind and above a body, pulled in so that it never enters the ground. */
export function followCamera<P extends { h: number }>(
  place: Place<P>,
  body: Mat4,
  pitch: number,
  distance: number,
): Mat4 {
  const eyes = nod(moved(place, body, [0, EYE_HEIGHT, 0]), pitch);
  for (let i = 0, d = distance; i < 12; i++, d *= 0.8) {
    const camera = moved(place, eyes, [0, 0, d]);
    if (place.ground.settle(camera).h * place.unit > CLEARANCE || d < CLOSEST) return camera;
  }
  return body;
}
