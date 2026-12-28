import { type Bubble, type Vec3, reachOf } from "./geometry";

/** Floats in `Params` of wgsl/common.wgsl. */
export const PARAMS_LENGTH = 36;

/** The ship's place in the bubble's frame, in units of its size: SHIP_AT in wgsl/scene.wgsl. */
export const SHIP_PLACE: Vec3 = [2.4, 0, -1.2];

/** What the shaders need to know of a frame; see `Params` in wgsl/common.wgsl. */
export interface ViewParams {
  readonly bubble: Bubble;
  /** The camera's place in the bubble's frame, and how far along the track the bubble is. */
  readonly at: Vec3;
  readonly track: number;
  /** Its tetrad (4-velocity, right, up, back) as (x, y, z; t) for someone who drifts with space. */
  readonly frame: readonly ArrayLike<number>[];
  /** Projection: the scales fx and fy, and the angle of a pixel. */
  readonly fx: number;
  readonly fy: number;
  readonly pixel: number;
  readonly stepScale: number;
  readonly doppler: boolean;
  /** Whether shifted light changes its brightness in full, or toned down for the screen. */
  readonly beaming: boolean;
  readonly exposure: number;
  /** Glow of the wall, and brightness of the whole picture. */
  readonly glow: number;
  readonly brightness: number;
  /** Size of the ship and half-width of the track, 0 for none. */
  readonly ship: number;
  readonly halfWidth: number;
  readonly grid: boolean;
}

/** Fills `d` with `Params` of wgsl/common.wgsl. */
export function packParams(d: Float32Array, p: ViewParams): void {
  const { v, radius, sigma } = p.bubble;
  d.set([...p.at, p.track], 0);
  for (let i = 0; i < 4; i++) d.set(p.frame[i], 4 + 4 * i);
  d.set([p.fx, p.fy, p.pixel, p.stepScale], 20);
  d.set([v, radius, sigma, reachOf(p.bubble)], 24);
  d.set([p.doppler ? 1 : 0, p.exposure, p.glow, p.brightness], 28);
  d.set([p.ship, p.halfWidth, p.grid ? 1 : 0, p.beaming ? 1 : 0], 32);
}
