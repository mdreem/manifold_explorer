import type { V3 } from "../relativity/worldline";
import { kindOf, solidHalf, solidHeight } from "./plan";
import { PITCH } from "./street";

/** Height of the eyes (m). */
export const EYE = 1.65;
/** Room between the eyes and a wall (m). */
const ROOM = 0.6;

/**
 * Keeps the eyes out of the ground and the buildings: moves them to the nearest free place, so
 * that you slide along a wall.
 */
export function keepOut([x, y, z]: V3): [number, number, number] {
  const eye: [number, number, number] = [x, Math.max(y, 0.4), z];
  const [i, j] = [Math.round(x / PITCH), Math.round(z / PITCH)];
  const kind = kindOf(i, j);
  const half = solidHalf(kind) + ROOM;
  const top = solidHeight(kind) + ROOM;
  const [dx, dz] = [x - i * PITCH, z - j * PITCH];
  const [ex, ez, ey] = [half - Math.abs(dx), half - Math.abs(dz), top - y];
  if (ex <= 0 || ez <= 0 || ey <= 0) return eye;
  if (ey < Math.min(ex, ez)) eye[1] = top;
  else if (ex < ez) eye[0] += Math.sign(dx || 1) * ex;
  else eye[2] += Math.sign(dz || 1) * ez;
  return eye;
}
