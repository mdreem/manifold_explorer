import { LEVELS, TILE, type Noise, type Vec3, levels, potential } from "./field";

/** Floats in `Params` of wgsl/common.wgsl. */
export const PARAMS_LENGTH = 40 + 12 * LEVELS;

/** What stands behind the ball: nothing but the sky, a planet, or a wall that the sun shines on. */
export type Behind = "sky" | "planet" | "wall";

/** What the shaders need to know of a frame; see `Params` in wgsl/common.wgsl. */
export interface ViewParams {
  readonly noise: Noise;
  readonly at: Vec3;
  /** The camera's tetrad (4-velocity, right, up, back) as (x, y, z; t) for someone at rest there. */
  readonly frame: readonly ArrayLike<number>[];
  /** Projection: the scales fx and fy, and the angle of a pixel. */
  readonly fx: number;
  readonly fy: number;
  readonly pixel: number;
  /** Length of the steps along a ray; see `stepLength`. */
  readonly step: number;
  readonly behind: Behind;
  /** Its distance from the ball's middle, and its radius or half its width. */
  readonly distance: number;
  readonly size: number;
  readonly doppler: boolean;
  /** Whether shifted light changes its brightness in full, or toned down for the screen. */
  readonly beaming: boolean;
  readonly exposure: number;
  /** A sky with coloured quarters and a grid, in place of galaxies. */
  readonly grid: boolean;
  /** The picture's size in pixels. */
  readonly width: number;
  readonly height: number;
  /** Follows a ray of its own for every pixel, to check the ones that are filled in. */
  readonly every?: boolean;
  /** How many rays may be borrowed from the pixels beside them, see `Pace`. 0 for none. */
  readonly level?: number;
}

/** Fills `d` with `Params` of wgsl/common.wgsl. */
export function packParams(d: Float32Array, p: ViewParams): void {
  const all = levels(p.noise);
  d.fill(0);
  d.set([...p.at, Math.exp(-potential(all, p.at).value)], 0);
  for (let i = 0; i < 4; i++) d.set(p.frame[i], 4 + 4 * i);
  d.set([p.fx, p.fy, p.pixel, p.step], 20);
  d.set([...all.map((l) => l.strength)], 24);
  d[27] = all.length;
  d.set([["sky", "planet", "wall"].indexOf(p.behind), p.distance, p.size], 28);
  d.set([p.doppler ? 1 : 0, p.beaming ? 1 : 0, p.exposure, p.grid ? 1 : 0], 32);
  d.set([p.width, p.height, p.every ? 1 : 0, p.level ?? 0], 36);
  // A texture has its first point half a point from its edge.
  all.forEach(({ turn, scale, shift }, i) =>
    turn.forEach((row, j) =>
      d.set([...row.map((x) => x * scale), shift[j] + 0.5 / TILE], 40 + 12 * i + 4 * j),
    ),
  );
}
