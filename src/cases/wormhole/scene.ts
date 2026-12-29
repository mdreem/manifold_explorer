import { boostFrame } from "../../math/boost";
import type { Vec3 } from "../../shell/motion";
import { dot3, norm3 } from "../../shell/motion";
import { cameraOf } from "../../wormhole/flight";
import type { Shape, Ship } from "../../wormhole/geometry";
import { packParams } from "../../wormhole/params";
import type { WormholeKnobs } from "./knobs";
import type { WormholeSim } from "./sim";

/** Where the planet sits: about 14° off the start's line through the throat. */
const PLANET_DIRECTION = norm3([1, 0.22, 0.12]);

/** The wormhole that the knobs describe. */
export function shapeOf(k: WormholeKnobs): Shape {
  const ellis = k.shape === "ellis";
  return {
    kind: k.shape,
    rho: k.rho,
    // Ellis has no cylinder: a hidden half-length left over from the Interstellar shape must
    // not move the planet, the start or the speed cap.
    a: ellis ? 0 : k.length,
    m: k.mass,
  };
}

/** The planet: its centre's ℓ, its direction from the throat's centre, and its radius. */
export interface Planet {
  readonly l: number;
  readonly m: Vec3;
  readonly size: number;
}

/**
 * The planet on the far side, if shown. It is a little off the line straight through the throat
 * from the start, so that it is not hidden behind its own lensed images.
 */
export function planetOf(k: WormholeKnobs): Planet | undefined {
  if (k.object !== "planet") return undefined;
  return { l: -(shapeOf(k).a + k.objectDistance), m: PLANET_DIRECTION, size: k.objectSize };
}

/** What the picture depends on besides the wormhole itself. */
export type Aboard = Pick<WormholeSim, "k" | "ship" | "velocity">;

/** The way the view boost goes, in the camera's axes (right, up, back). */
export function boostDirection({ boostDir }: WormholeKnobs, { axes, n }: Ship): Vec3 {
  if (boostDir !== "throat") return [0, 0, -1]; // forward = −back
  // −n, the direction of decreasing ℓ: towards the throat from home, and on away from it
  // once through, so the boost does not flip as you cross.
  return axes.map((a) => -dot3(a, n)) as Vec3;
}

/**
 * The camera's tetrad as (x, y, z; t) in the picture: at rest, (0, 0, 0, 1) and the ship's axes.
 * In real flight it moves with the ship, else with the view boost, which leaves the ship where it is.
 */
export function cameraFrame({ k, ship, velocity }: Aboard): Float64Array[] {
  const own = cameraOf({ ship, velocity });
  return k.flight === "real" ? own : boostFrame(own, boostDirection(k, ship), k.beta);
}

/** The direction in the frame at rest of what the camera sees in direction v (picture), as in view.wgsl. */
export function seenAtRest(aboard: Aboard, v: Vec3): Vec3 {
  const [e0, ...axes] = cameraFrame(aboard);
  const parts = aboard.ship.axes.map((a) => dot3(a, v));
  return norm3(
    [0, 1, 2].map((c) => axes.reduce((sum, e, i) => sum + parts[i] * e[c], -e0[c])) as Vec3,
  );
}

/** Rays in the table. */
export const raysOf = (k: WormholeKnobs): number => Math.round(k.table);

/** Writes the shaders' uniforms for a picture this large. */
export function writeUniforms(
  d: Float32Array,
  sim: WormholeSim,
  width: number,
  height: number,
): void {
  const { k, ship, time } = sim;
  const fy = 1 / Math.tan((k.fov * Math.PI) / 360);
  packParams(d, {
    shape: shapeOf(k),
    l: ship.l,
    n: ship.n,
    frame: cameraFrame(sim),
    fx: (fy * height) / width,
    fy,
    pixel: 2 / (fy * height),
    time,
    tableSize: raysOf(k),
    stepScale: k.stepScale,
    grid: k.sky === "grid",
    exposure: k.exposure,
    doppler: k.doppler,
    object: planetOf(k),
  });
}
