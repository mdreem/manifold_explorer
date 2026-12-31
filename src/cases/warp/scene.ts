import { boostFrame } from "../../math/boost";
import { type Axes, type Vec3, dot3 } from "../../shell/motion";
import { type Stop, placeAt, speedAt } from "../../warp/arrival";
import { type Bubble, profile, radiusAt, reachOf } from "../../warp/geometry";
import { packParams } from "../../warp/params";
import type { WarpKnobs } from "./knobs";
import type { WarpSim } from "./sim";

/** The colours of the beacons repeat after this length of track, and so does the grid. */
export const TRACK_PERIOD = 12;
/**
 * The ship's size, 0 for none, and its place in the bubble. For someone on board it is small, a little ahead
 * of the middle and below it: the middle itself is kept for the camera, because only there the view is
 * the same all round the flight. For those outside it is in the middle, and large enough to be seen.
 */
export function shipOf(k: WarpKnobs): { size: number; at: Vec3 } {
  const aboard = k.seat === "aboard";
  const size = (aboard ? 0.13 : k.seat === "ahead" ? WAITED_FOR : 0.35) * k.radius;
  return { size: k.ship ? size : 0, at: aboard ? [2.4 * size, 0, -1.2 * size] : [0, 0, 0] };
}
/** The fastest, against space around it, that a camera on board is held in place. */
const HOLD = 0.9;

const FLIGHT: Vec3 = [1, 0, 0];

/** The bubble that the knobs describe. */
export const bubbleOf = (k: WarpKnobs): Bubble => ({ v: k.warp, radius: k.radius, sigma: k.sigma });

/** How the bubble arrives, for those who watch it stop. */
export const stopOf = (k: WarpKnobs): Stop => ({ v: k.warp, brake: k.brake });

/** The speed of the bubble at this moment. */
export const speedNow = ({ k, clock }: Pick<WarpSim, "k" | "clock">): number =>
  k.seat === "ahead" ? speedAt(stopOf(k), clock) : k.warp;

/** An arrival starts with the ship this far from where it stops, or further. The map shows that much from the start. */
export const FAR_AWAY = 30;

/** Both ships are drawn this large when you wait for one, in parts of the bubble's radius. */
const WAITED_FOR = 0.6;

/** The ship that waits: its size, and its place counted from where the other one stops. The bubble does not reach it. */
export function hostOf(k: WarpKnobs): { size: number; at: Vec3 } {
  const size = WAITED_FOR * k.radius;
  return { size: k.ship ? size : 0, at: [reachOf(bubbleOf(k)) + 1.5 * size, 0, 0] };
}

/**
 * How far the beacons and the grid are from the middle of the track: just outside the wall, where the
 * bubble hardly moves space any more.
 */
export const halfWidthOf = (k: WarpKnobs): number => k.radius + 1 + 1.5 / k.sigma;

/**
 * How far from the middle someone on board can be and still keep up. Space runs back past them at
 * v (1 − f), which must stay below light speed.
 */
export const holdRadius = (b: Bubble): number =>
  b.v > HOLD ? radiusAt(b, 1 - HOLD / b.v) : Infinity;

/** What the camera's frame depends on. */
type Camera = Pick<WarpSim, "k" | "at" | "axes">;

/** The way the view boost goes, in the camera's axes (right, up, back). */
export const boostDirection = ({ k, axes }: Camera): Vec3 =>
  k.boostDir === "flight" ? (axes.map((a) => dot3(a, FLIGHT)) as Vec3) : [0, 0, -1];

/**
 * The camera's tetrad as (x, y, z; t) for someone who drifts with space. Outside the camera drifts
 * itself. On board it is held in place against the drift. The view boost comes on top.
 */
export function cameraFrame(c: Camera): Float64Array[] {
  const { k, at, axes } = c;
  const drifting = [[0, 0, 0, 1], ...axes.map((a) => [...a, 0])];
  const against = k.seat === "aboard" ? k.warp * profile(bubbleOf(k), Math.hypot(...at)).rest : 0;
  const held = boostFrame(
    drifting,
    axes.map((a) => dot3(a, FLIGHT)),
    against,
  );
  return boostFrame(held, boostDirection(c), k.beta);
}

/** The start of the ray that the camera sees in direction `d` (in the picture), as in view.wgsl. */
export function rayTowards(axes: Axes, [e0, ...e]: readonly Float64Array[], d: Vec3): Vec3 {
  const parts = axes.map((a) => dot3(a, d));
  return [0, 1, 2].map((c) => e.reduce((sum, x, i) => sum + parts[i] * x[c], -e0[c])) as Vec3;
}

/** Writes the shaders' uniforms for a picture this large. */
export function writeUniforms(d: Float32Array, sim: WarpSim, width: number, height: number): void {
  const { k } = sim;
  const ship = shipOf(k);
  const host = hostOf(k);
  const [x, y, z] = host.at;
  const fy = 1 / Math.tan((k.fov * Math.PI) / 360);
  packParams(d, {
    bubble: bubbleOf(k),
    at: sim.at,
    track: sim.track,
    frame: cameraFrame(sim),
    fx: (fy * height) / width,
    fy,
    pixel: 2 / (fy * height),
    stepScale: k.stepScale,
    doppler: k.doppler,
    beaming: k.beaming,
    exposure: k.exposure,
    glow: k.wall ? 1 : 0,
    brightness: sim.brightness,
    ship: ship.size,
    shipAt: ship.at,
    halfWidth: k.track === "none" ? 0 : halfWidthOf(k),
    grid: k.track === "all",
    arrival: {
      since: sim.clock,
      brake: k.brake,
      host: { size: host.size, at: [x - placeAt(stopOf(k), sim.clock), y, z] },
    },
  });
}
