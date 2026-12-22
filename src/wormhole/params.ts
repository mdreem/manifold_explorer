import { type Shape, escapeDistance } from "./geometry";

/** Steps after which a ray that has not escaped counts as trapped. */
const MAX_STEPS = 20000;

/** What the wormhole's shaders need to know of a frame. */
export interface View {
  shape: Shape;
  /** The camera: its ℓ, and its direction n from the centre in the picture. */
  l: number;
  n: ArrayLike<number>;
  /** Its tetrad (4-velocity, right, up, back) as (picture x, y, z; t). */
  frame: readonly ArrayLike<number>[];
  /** Projection: the scales fx and fy, and the angle of a pixel. */
  fx: number;
  fy: number;
  pixel: number;
  time: number;
  /** Rays in the table, and their step length as a fraction of r. */
  tableSize: number;
  stepScale: number;
  grid: boolean;
  exposure: number;
  doppler: boolean;
  /** The planet: its centre's ℓ and direction m, and its radius. */
  object?: { l: number; m: ArrayLike<number>; size: number };
}

/** Floats in `Params` of wgsl/common.wgsl. */
export const PARAMS_LENGTH = 40;
/** Bytes per table entry: three vec4s, see wgsl/build.wgsl. */
export const TABLE_STRIDE = 48;

/** Fills `d` with `Params` of wgsl/common.wgsl. */
export function packParams(d: Float32Array, v: View): void {
  const s = v.shape;
  d.set([v.n[0], v.n[1], v.n[2], v.l], 0);
  for (let i = 0; i < 4; i++) d.set(v.frame[i], 4 + 4 * i);
  d.set([v.fx, v.fy, v.pixel, v.time], 20);
  d.set([s.kind === "ellis" ? 0 : 1, s.rho, s.a, s.m], 24);
  d.set([v.stepScale, MAX_STEPS, escapeDistance(s, v.l), v.tableSize], 28);
  d.set([v.grid ? 1 : 0, v.exposure, v.object?.l ?? 0, v.doppler ? 1 : 0], 32);
  d.set(v.object?.m ?? [1, 0, 0], 36);
  d[39] = v.object?.size ?? 0;
}
