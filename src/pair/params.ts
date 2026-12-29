import { type Pair, type Vec3, farOut, potential, totalMass } from "./geometry";

/** Floats in `Params` of wgsl/common.wgsl. */
export const PARAMS_LENGTH = 44;

/** What the shaders need to know of a frame; see `Params` in wgsl/common.wgsl. */
export interface ViewParams {
  readonly pair: Pair;
  readonly at: Vec3;
  /** The camera's tetrad (4-velocity, right, up, back) as (x, y, z; t) for someone at rest there. */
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
  /** A sky with coloured quarters and a grid, in place of stars. */
  readonly grid: boolean;
  /** Paints each shadow in the colour of the hole that casts it. */
  readonly paint: boolean;
  /** The picture's size in pixels. */
  readonly width: number;
  readonly height: number;
  /** Follows a ray of its own for every pixel, to check the ones that are filled in. */
  readonly every?: boolean;
}

/** Fills `d` with `Params` of wgsl/common.wgsl. */
export function packParams(d: Float32Array, p: ViewParams): void {
  const [a, b] = p.pair;
  d.set([...p.at, potential(p.pair, p.at).u], 0);
  for (let i = 0; i < 4; i++) d.set(p.frame[i], 4 + 4 * i);
  d.set([p.fx, p.fy, p.pixel, p.stepScale], 20);
  d.set([...a.at, a.mass, ...b.at, b.mass], 24);
  d.set([a.trap, b.trap, farOut(p.pair), totalMass(p.pair)], 32);
  const sky = (p.grid ? 1 : 0) + (p.paint ? 2 : 0);
  d.set([p.doppler ? 1 : 0, p.beaming ? 1 : 0, p.exposure, sky], 36);
  d.set([p.width, p.height, p.every ? 1 : 0], 40);
}
