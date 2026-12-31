import { blackbodyRgb } from "../../bh/blackbody";
import { boostFrame } from "../../math/boost";
import { type Spot, packParams } from "../../neutron/params";
import { kmOf, orbitSpeed, secondsOf } from "../../neutron/star";
import { type Vec3, cross3, dot3, norm3 } from "../../shell/motion";
import type { StarKnobs } from "./knobs";
import type { StarSim } from "./sim";

/**
 * The hot spots of PSR J0740+6620: the sample that fits best in Salmi et al. 2024, table 1. (That
 * sample has a radius of 11.24 km. The star's size and mass are the medians of all samples.) The longitude of the second
 * comes from its two phases, −0.323 and −0.255 turns, which count from opposite sides of the star.
 */
export const SPOTS: readonly [Spot, Spot] = [
  { colatitude: 1.28, longitude: 0, size: 0.151, kelvin: 10 ** 6.054 },
  {
    colatitude: 1.7,
    longitude: 2 * Math.PI * (0.5 - 0.323 + 0.255),
    size: 0.124,
    kelvin: 10 ** 6.093,
  },
];
/**
 * The rest of the ground (K). Nobody has measured it for this star. For PSR J0437−4715, which is of the same
 * kind, González-Caniulef et al. 2019 find 2.3e5 K as seen from afar, which is this much on its ground.
 */
const GROUND_KELVIN = 2.8e5;

/** The X-ray camera divides frequencies by this. */
const XRAY_TUNING = 200;

/** Radius of the star in units of its mass. */
export const radiusOf = (k: StarKnobs): number => k.radius / kmOf(k.mass);
/** Its turn (rad) per unit of time. */
export const omegaOf = (k: StarKnobs): number => 2 * Math.PI * k.spin * secondsOf(k.mass);

const luminance = ([r, g, b]: readonly number[]): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** What brings the star's light to the screen's range. It does not depend on the knobs for the star. */
function gainOf(k: StarKnobs): number {
  // An eye sees the ground, the X-ray camera the spots. From afar they arrive at about 0.72 times this heat.
  return k.eye === "eye"
    ? 0.5 / luminance(blackbodyRgb(0.72 * GROUND_KELVIN))
    : 0.8 / luminance(blackbodyRgb((0.72 * SPOTS[0].kelvin) / XRAY_TUNING));
}

/** What the camera's frame depends on. */
export type Camera = Pick<StarSim, "k" | "at" | "axes" | "way">;

const BOOST_WAYS: Record<StarKnobs["boostDir"], Vec3> = {
  view: [0, 0, -1],
  right: [1, 0, 0],
  up: [0, 1, 0],
};

/** The camera's tetrad as (x, y, z; t) for someone held in place there: the orbit's speed, then the boost. */
export function cameraFrame({ k, at, axes, way }: Camera): Float64Array[] {
  const held = [[0, 0, 0, 1], ...axes.map((a) => [...a, 0])];
  const speed = way ? orbitSpeed(Math.hypot(...at) / kmOf(k.mass)) : 0;
  const riding = boostFrame(held, way ? axes.map((a) => dot3(a, way)) : [0, 0, 1], speed);
  return boostFrame(riding, BOOST_WAYS[k.boostDir], k.beta);
}

/** The direction, for someone held in place, of what the camera sees in direction `d` of its picture. */
export function seenAtRest(c: Camera, d: Vec3): Vec3 {
  const [e0, ...e] = cameraFrame(c);
  const parts = c.axes.map((a) => dot3(a, d));
  return norm3(
    [0, 1, 2].map((j) => e.reduce((sum, x, i) => sum + parts[i] * x[j], -e0[j])) as Vec3,
  );
}

/** The direction of a free orbit through `at` that keeps closest to `towards`. */
export function orbitWay(at: Vec3, towards: Vec3): Vec3 {
  const out = norm3(at);
  const level = (v: Vec3) => v.map((x, i) => x - dot3(v, out) * out[i]) as Vec3;
  const way = level(towards);
  if (Math.hypot(...way) > 1e-3) return norm3(way);
  return norm3(level(cross3(out, Math.abs(out[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])));
}

/** Writes the shaders' uniforms for a picture this large. */
export function writeUniforms(d: Float32Array, sim: StarSim, width: number, height: number): void {
  const { k } = sim;
  const unit = kmOf(k.mass);
  const fy = 1 / Math.tan((k.fov * Math.PI) / 360);
  packParams(d, {
    at: sim.at.map((x) => x / unit) as Vec3,
    frame: cameraFrame(sim),
    fx: (fy * height) / width,
    fy,
    pixel: 2 / (fy * height),
    stepScale: k.stepScale,
    radius: radiusOf(k),
    omega: omegaOf(k),
    turned: sim.turned,
    doppler: k.doppler,
    bending: k.bending,
    exposure: k.exposure,
    paint: k.paint,
    kelvin: GROUND_KELVIN,
    spots: SPOTS,
    tuned: k.eye === "eye" ? 1 : XRAY_TUNING,
    gain: gainOf(k),
  });
}
