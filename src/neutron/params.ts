import type { Vec3 } from "../shell/motion";
import { clockRate } from "./star";

/** Floats in `Params` of wgsl/common.wgsl. */
export const PARAMS_LENGTH = 48;

/** A round patch of the ground with a temperature of its own. */
export interface Spot {
  /** Angle from the north pole, and longitude (rad). */
  readonly colatitude: number;
  readonly longitude: number;
  /** Angle from its middle to its edge, as seen from the star's centre (rad). */
  readonly size: number;
  readonly kelvin: number;
}

/** How the ground is painted, as an aid. */
export const PAINTS = { none: 0, grid: 1, earth: 2 } as const;
export type Paint = keyof typeof PAINTS;

/** What the shaders need to know of a frame. Lengths and times are in units of the star's mass. */
export interface ViewParams {
  /** The camera's place, with the star's axis along z. */
  readonly at: Vec3;
  /** Its tetrad (4-velocity, right, up, back) as (x, y, z; t) for someone who is held in place there. */
  readonly frame: readonly ArrayLike<number>[];
  /** Projection: the scales fx and fy, and the angle of a pixel. */
  readonly fx: number;
  readonly fy: number;
  readonly pixel: number;
  readonly stepScale: number;
  readonly radius: number;
  /** The star's turn per unit of time, and how far it has turned at the camera's time (rad). */
  readonly omega: number;
  readonly turned: number;
  readonly doppler: boolean;
  readonly bending: boolean;
  readonly exposure: number;
  readonly paint: Paint;
  /** Temperature of the ground outside of the spots (K). */
  readonly kelvin: number;
  readonly spots: readonly [Spot, Spot];
  /** The camera divides all frequencies of the star's light by this. */
  readonly tuned: number;
  /** What the star's light is multiplied by for the screen. */
  readonly gain: number;
}

/** Fills `d` with `Params` of wgsl/common.wgsl. */
export function packParams(d: Float32Array, p: ViewParams): void {
  d.set([...p.at, Math.hypot(...p.at)], 0);
  for (let i = 0; i < 4; i++) d.set(p.frame[i], 4 + 4 * i);
  d.set([p.fx, p.fy, p.pixel, p.stepScale], 20);
  d.set([p.radius, p.omega, p.turned, clockRate(p.radius)], 24);
  d.set([p.doppler ? 1 : 0, p.bending ? 1 : 0, p.exposure, PAINTS[p.paint]], 28);
  d.set([p.kelvin, ...p.spots.map((s) => s.kelvin), p.gain], 32);
  p.spots.forEach(({ colatitude, longitude, size }, i) => {
    const s = Math.sin(colatitude);
    d.set(
      [s * Math.cos(longitude), s * Math.sin(longitude), Math.cos(colatitude), size],
      36 + 4 * i,
    );
  });
  d[44] = p.tuned;
}
