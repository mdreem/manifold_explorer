import { boostFrame } from "../../math/boost";
import type { Noise } from "../../noise/field";
import { stepLength } from "../../noise/geometry";
import { packParams } from "../../noise/params";
import { type Axes, type Vec3, dot3 } from "../../shell/motion";
import { FLAT, type NoiseKnobs } from "./knobs";
import type { NoiseSim } from "./sim";

/** Radius of the planet, and half the width of the wall. */
export const SIZE = { sky: 0, planet: 3.5, wall: 14 } as const;

/** The noise that the knobs describe. */
export const noiseOf = ({ strength, size, fine, pattern }: NoiseKnobs): Noise => ({
  strength: strength <= FLAT ? 0 : 10 ** strength,
  size,
  fine,
  pattern,
});

/** What the camera's frame depends on. */
type Camera = Pick<NoiseSim, "k" | "axes">;

/** The camera's tetrad as (x, y, z; t) for someone at rest at its place, with the view boost. */
export function cameraFrame({ k, axes }: Camera): Float64Array[] {
  const resting = [[0, 0, 0, 1], ...axes.map((a) => [...a, 0])];
  return boostFrame(resting, k.boostDir === "right" ? [1, 0, 0] : [0, 0, -1], k.beta);
}

/** Where the light comes from that the camera sees in direction `d` in space. As in view.wgsl. */
export function rayTowards(axes: Axes, [e0, ...e]: readonly Float64Array[], d: Vec3): Vec3 {
  const parts = axes.map((a) => dot3(a, d));
  return [0, 1, 2].map((c) => e.reduce((sum, x, i) => sum + parts[i] * x[c], -e0[c])) as Vec3;
}

/** The angle from the top to the bottom of the picture (rad), with the zoom. */
export const viewAngle = (k: NoiseKnobs): number =>
  2 * Math.atan(Math.tan((k.fov * Math.PI) / 360) / k.zoom);

/** All that the light on the wall depends on, as a text to compare. */
export const lightKey = ({ strength, size, fine, pattern, distance }: NoiseKnobs) =>
  [strength, size, fine, pattern, distance].join();

/**
 * Length of the steps for the picture. With strong, small and fine noise at once it is no longer exact, and nobody
 * could tell: neighbouring pixels have nothing to do with each other there. But a picture could take seconds.
 */
const viewStep = (k: NoiseKnobs): number => Math.max(stepLength(noiseOf(k), k.stepScale), 0.1);

/**
 * So many times longer are the steps while rays are saved anyway. Two in a thousand pixels then look different, and
 * three in a hundred with the wildest noise, where they are as good as random.
 */
const HASTE = 1.5;

/**
 * Length of the steps for the light on the wall. How bright it is there depends on how fast neighbouring rays part,
 * where the error of a long step shows as stripes. It is done once for many pictures, so it may take longer.
 */
export const lightStep = (k: NoiseKnobs): number => Math.max(stepLength(noiseOf(k), 0.02), 0.06);

/** Writes the shaders' uniforms for a picture this large. */
export function writeUniforms(
  d: Float32Array,
  sim: NoiseSim,
  width: number,
  height: number,
  {
    level = 0,
    step = viewStep(sim.k) * (level ? HASTE : 1),
  }: { level?: number; step?: number } = {},
): void {
  const { k } = sim;
  const fy = 1 / Math.tan(viewAngle(k) / 2);
  packParams(d, {
    noise: noiseOf(k),
    at: sim.at,
    frame: cameraFrame(sim),
    fx: (fy * height) / width,
    fy,
    pixel: 2 / (fy * height),
    step,
    behind: k.behind,
    distance: k.distance,
    size: SIZE[k.behind],
    doppler: k.doppler,
    beaming: k.beaming,
    exposure: k.exposure,
    grid: k.sky === "grid",
    width,
    height,
    level,
  });
}
