import type { Flat } from "./geometry";
import { type Moment, momentAt } from "./trip";

/** Bodies in `Params` of wgsl/common.wgsl: you, the traveller before the trip, and after it. */
export const BODIES = 3;
/** Floats in `Params`. */
export const PARAMS_LENGTH = 40 + 8 * BODIES;

/** Parts of the trip that can be in sight at once, and moments stored for each. WAY_… in wgsl/people.wgsl. */
export const WAY_PARTS = 3;
export const WAY_MOMENTS = 128;
const FLOATS_PER_PART = 4 + 8 * WAY_MOMENTS;
/** Floats in `way`. */
export const WAY_LENGTH = WAY_PARTS * FLOATS_PER_PART;

/** Someone who stands still. Places are in the camera's coordinates (geometry.ts), heights from its height. */
export interface Standing {
  readonly q: Flat;
  readonly z: number;
  readonly heading: number;
  /** They stand there from this time to that (metres of light travel, 0 is now at the camera). */
  readonly from: number;
  readonly to: number;
  /** What their clock shows at time 0 (s). */
  readonly clock: number;
  /** Where they start in the people's buffer, or undefined if they are not there. */
  readonly who?: number;
}

export interface Ball {
  readonly q: Flat;
  readonly z: number;
  readonly radius: number;
  /** By how much its own axes are turned against the camera's. */
  readonly turn: number;
}

/** What the shaders need to know of a frame; see `Params` in wgsl/common.wgsl. */
export interface ViewParams {
  readonly R: number;
  /** The camera's place in the garden. */
  readonly q: Flat;
  readonly z: number;
  /** Its tetrad (4-velocity, right, up, back) as (x, y, z; t) for someone at rest with the matter. */
  readonly frame: readonly ArrayLike<number>[];
  readonly fx: number;
  readonly fy: number;
  /** The angle of a pixel. */
  readonly pixel: number;
  /** Metres that light covers in a second. */
  readonly c: number;
  readonly doppler: boolean;
  readonly beaming: boolean;
  readonly exposure: number;
  readonly brightness: number;
  /** 0 none, 1 stone and glass, 2 stone. */
  readonly floor: number;
  /** The axis of the column of lanterns, as the camera has it. */
  readonly lanterns?: Flat;
  readonly stars: boolean;
  /** Parts of the way that are filled in, and who walks it. */
  readonly parts: number;
  readonly earth?: Ball;
  readonly traveller?: number;
  readonly bodies: readonly (Standing | undefined)[];
}

/** Fills `d` with `Params` of wgsl/common.wgsl. */
export function packParams(d: Float32Array, p: ViewParams): void {
  d.set([...p.q, p.z, p.R], 0);
  for (let i = 0; i < 4; i++) d.set(p.frame[i], 4 + 4 * i);
  d.set([p.fx, p.fy, p.pixel, p.c], 20);
  d.set([p.doppler ? 1 : 0, p.beaming ? 1 : 0, p.exposure, p.brightness], 24);
  d.set([p.floor, p.lanterns ? 1 : 0, p.stars ? 1 : 0, p.parts], 28);
  const e = p.earth;
  d.set(e ? [...e.q, e.z, e.radius] : [0, 0, 0, 0], 32);
  d.set([e?.turn ?? 0, p.traveller ?? -1, ...(p.lanterns ?? [0, 0])], 36);
  for (let i = 0; i < BODIES; i++) {
    const b = p.bodies[i];
    d.set(b ? [...b.q, b.z, b.heading] : [0, 0, 0, 0], 40 + 8 * i);
    d.set(b?.who === undefined ? [0, 0, 0, -1] : [b.from, b.to, b.clock, b.who], 44 + 8 * i);
  }
}

/**
 * Fills `d` with the parts of a trip, each spread evenly over time so that the shader finds a moment
 * without searching. `gait` turns metres walked into frames of the walk, and clocks start at `clock` (s).
 */
export function packWay(
  d: Float32Array,
  parts: readonly (readonly Moment[])[],
  c: number,
  clock: number,
  gait: (walked: number) => number,
): void {
  parts.slice(0, WAY_PARTS).forEach((part, i) => {
    const at = i * FLOATS_PER_PART;
    const [t0, t1] = [part[0].t, part[part.length - 1].t];
    d.set([t0, t1, 0, 0], at);
    let from = 0;
    for (let j = 0; j < WAY_MOMENTS; j++) {
      const [m, next] = momentAt(part, t0 + ((t1 - t0) * j) / (WAY_MOMENTS - 1), from);
      from = next;
      d.set([...m.q, m.heading, m.speed, clock + m.own / c, gait(m.walked), 0, 0], at + 4 + 8 * j);
    }
  });
}
