import type { LightBoost } from "./boost";
import type { Mat4 } from "./mat4";
import type { Space } from "./space";

/** What a camera sees: everything within `distance` (model units) inside its field of view. */
export interface Sight {
  /** World to camera. */
  readonly view: Mat4;
  readonly distance: number;
  /** Vertical field of view in radians, and width over height. */
  readonly fovY: number;
  readonly aspect: number;
  /** The motion of an observer flying past the camera, who sees more of what is behind it. */
  readonly boost?: LightBoost;
}

/** Radius ↦ size of |xyz| of a point that far from the camera: d in E³, sinh d in H³. */
function sizeAt(space: Space, d: number): number {
  return space.curvature < 0 ? Math.sinh(d) : d;
}

/**
 * Whether a ball of this radius around a point given in camera coordinates may be in sight, in E³
 * or H³. The planes bounding the view pass through the camera, so in both models they are
 * n · xyz = 0, and n · xyz is the distance d from the plane in E³ and sinh d in H³.
 *
 * A moving observer sees the ball elsewhere and in another size, but still as a round disc, since
 * aberration maps circles on the sky to circles. The disc round the unit vector n with half-angle
 * α, sin α = side / |v|, is the 4-vector (cos α, n), perpendicular to the light along its edge, and
 * it transforms like that light. Multiplied by |v| this gives v' = v + u (u·v / (γ + 1) + √(v² −
 * side²)), and the disc lies outside a plane with the unit normal m when m · v' > side: the test
 * at rest, for a point that has been moved.
 */
export function sightTest(
  space: Space,
  sight: Omit<Sight, "view">,
  radius: number,
): (x: number, y: number, z: number) => boolean {
  const v = sight.fovY / 2;
  const h = Math.atan(Math.tan(v) * sight.aspect);
  const [ch, sh, cv, sv] = [Math.cos(h), Math.sin(h), Math.cos(v), Math.sin(v)];
  const far = (sizeAt(space, sight.distance + radius) + 1e-9) ** 2;
  const side = sizeAt(space, radius) + 1e-9;
  const inFrame = (x: number, y: number, z: number): boolean =>
    Math.abs(x) * ch + z * sh <= side && Math.abs(y) * cv + z * sv <= side;
  if (!sight.boost) return (x, y, z) => x * x + y * y + z * z <= far && inFrame(x, y, z);
  const {
    u: [ux, uy, uz],
    gamma,
  } = sight.boost;
  return (x, y, z) => {
    const rr = x * x + y * y + z * z;
    if (rr > far) return false;
    // The camera is inside the ball.
    if (rr <= side * side) return true;
    const along = ux * x + uy * y + uz * z;
    const edge = Math.sqrt(rr - side * side);
    // Seen so large that it covers more than half of the sky.
    if (gamma * edge + along <= 0) return true;
    const s = along / (gamma + 1) + edge;
    return inFrame(x + s * ux, y + s * uy, z + s * uz);
  };
}
