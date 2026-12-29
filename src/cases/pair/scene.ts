import { boostFrame } from "../../math/boost";
import { gammaOfW } from "../../pair/geometry";
import { packParams } from "../../pair/params";
import { type Axes, type Vec3, dot3 } from "../../shell/motion";
import type { PairKnobs } from "./knobs";
import type { PairSim } from "./sim";

/** What the camera's frame depends on. */
type Camera = Pick<PairSim, "k" | "w" | "axes">;

/**
 * The camera's tetrad as (x, y, z; t) for someone at rest at its place: the ship's, which moves if it
 * falls, and the view boost on top.
 */
export function cameraFrame({ k, w, axes }: Camera): Float64Array[] {
  const resting = [[0, 0, 0, 1], ...axes.map((a) => [...a, 0])];
  const own = boostFrame(
    resting,
    axes.map((a) => dot3(a, w)),
    Math.hypot(...w) / gammaOfW(w),
  );
  return boostFrame(own, k.boostDir === "right" ? [1, 0, 0] : [0, 0, -1], k.beta);
}

/**
 * Where the light comes from that the camera sees along the direction `d` in space, for someone at rest at
 * its place. Its length is the light's frequency for them. As in view.wgsl.
 */
export function rayTowards(axes: Axes, [e0, ...e]: readonly Float64Array[], d: Vec3): Vec3 {
  const parts = axes.map((a) => dot3(a, d));
  return [0, 1, 2].map((c) => e.reduce((sum, x, i) => sum + parts[i] * x[c], -e0[c])) as Vec3;
}

/** The angle from the top to the bottom of the picture (rad), with the zoom. */
export const viewAngle = (k: PairKnobs): number =>
  2 * Math.atan(Math.tan((k.fov * Math.PI) / 360) / k.zoom);

/** Writes the shaders' uniforms for a picture this large. */
export function writeUniforms(d: Float32Array, sim: PairSim, width: number, height: number): void {
  const { k } = sim;
  const fy = 1 / Math.tan(viewAngle(k) / 2);
  packParams(d, {
    pair: sim.pair,
    at: sim.at,
    frame: cameraFrame(sim),
    fx: (fy * height) / width,
    fy,
    pixel: 2 / (fy * height),
    stepScale: k.stepScale,
    doppler: k.doppler,
    beaming: k.beaming,
    exposure: k.exposure,
    grid: k.sky === "grid",
    paint: k.paint,
    width,
    height,
  });
}
