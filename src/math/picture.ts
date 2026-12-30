/** How much of what is around the camera its picture shows. */

type Vec3 = [number, number, number];

/** The picture's vertical field of view in radians, and its width over its height. */
export interface Lens {
  readonly fovY: number;
  readonly aspect: number;
}

/** Half the angle that the picture shows along a line through its middle, which goes `right` and `up` like this. */
export function halfAngle({ fovY, aspect }: Lens, right = 1, up = 0): number {
  const l = Math.hypot(right, up) || 1;
  const tall = Math.tan(fovY / 2);
  // The line leaves the picture at the side or at the top, whichever comes first.
  return Math.atan(l * Math.min((tall * aspect) / Math.abs(right), tall / Math.abs(up)));
}

/**
 * Directions across the picture, evenly from edge to edge, through its middle and along the plane of a map with this
 * normal: seen from the map's side they lie as flat as they can. They all lie in the plane if you look along it. Each is
 * given along the camera's axes (right, up, back), and so are `axes` in the coordinates of the normal.
 */
export function acrossPicture(
  [right, up]: readonly (readonly number[])[],
  normal: readonly number[],
  lens: Lens,
  count: number,
): Vec3[] {
  const along = (e: readonly number[]) => e[0] * normal[0] + e[1] * normal[1] + e[2] * normal[2];
  // The line in the picture that lies in the plane is at right angles to the normal.
  let [x, y] = [along(up), -along(right)];
  const l = Math.hypot(x, y);
  // Straight at the map every line does. Take the level one.
  if (l < 1e-3) [x, y] = [1, 0];
  else [x, y] = [x / l, y / l];
  const half = halfAngle(lens, x, y);
  return Array.from({ length: count }, (_, i) => {
    const t = half * ((2 * i) / (count - 1) - 1);
    return [x * Math.sin(t), y * Math.sin(t), -Math.cos(t)];
  });
}

/** A direction along the camera's axes (right, up, back) in the coordinates of the axes. */
export const fromCamera = (axes: readonly (readonly number[])[], d: readonly number[]): Vec3 =>
  [0, 1, 2].map((i) => axes.reduce((sum, e, j) => sum + d[j] * e[i], 0)) as Vec3;
