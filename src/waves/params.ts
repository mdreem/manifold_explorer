import { STEP, COUNT, FIRST } from "./merger";
import { turning } from "./medium";
import type { Polar, Strain, Vec3 } from "./wave";

/** Places in the trail of wgsl/common.wgsl, and floats in its `Params`. */
export const TRAIL_LENGTH = 64;
export const PARAMS_LENGTH = 13 * 4 + TRAIL_LENGTH * 4;

/** The telescope: a round window in the picture that shows a small piece of the sky. */
export interface Telescope {
  /** Its middle in the picture, −1 to 1 each way, and its radius over half the picture's height. */
  readonly middle: readonly [number, number];
  readonly radius: number;
  /** Half its field of view (rad), the angle of a pixel in it, and the length of its scale bar (rad). */
  readonly half: number;
  readonly pixel: number;
  readonly bar: number;
  /** Right, up and back. */
  readonly axes: readonly Vec3[];
  readonly trail: readonly Past[];
}

/** An earlier moment: the strain, and how much further than now the holes' pull moved the stars (rad). */
export interface Past {
  readonly strain: Strain;
  readonly pull: number;
}

/** What the shaders need to know of a frame; see `Params` in wgsl/common.wgsl. */
export interface ViewParams {
  readonly eye: Vec3;
  /** When light that arrives now would have passed the holes, had it needed no time (medium.ts). */
  readonly time: number;
  readonly running: boolean;
  readonly axes: readonly Vec3[];
  readonly fx: number;
  readonly fy: number;
  readonly pixel: number;
  readonly polar: Polar;
  readonly strain: Strain;
  readonly stepScale: number;
  readonly exposure: number;
  /** How far from the holes a ray is followed step by step. */
  readonly far: number;
  /** 1/ψ² at the eye. */
  readonly clock: number;
  readonly bending: boolean;
  readonly colours: boolean;
  readonly telescope?: Telescope;
}

/** Fills `d` with `Params` of wgsl/common.wgsl. */
export function packParams(d: Float32Array, p: ViewParams): void {
  const flag = (on: boolean) => (on ? 1 : 0);
  const [right, up, back] = p.axes;
  d.fill(0);
  d.set([...p.eye, p.time], 0);
  d.set([...right, p.fx, ...up, p.fy, ...back, p.pixel], 4);
  d.set([...p.polar.theta, p.strain[0], ...p.polar.phi, p.strain[1]], 16);
  d.set([FIRST, 1 / STEP, COUNT - 1, flag(p.running)], 24);
  d.set([p.stepScale, p.exposure, p.far, p.clock], 28);
  d.set([turning.rate, turning.core, flag(p.bending), flag(p.colours)], 32);
  const t = p.telescope;
  if (!t) return;
  const trail = t.trail.slice(0, TRAIL_LENGTH);
  d.set([...t.middle, t.radius, Math.tan(t.half)], 36);
  d.set([...t.axes[0], trail.length, ...t.axes[1], t.bar / t.half, ...t.axes[2], t.pixel], 40);
  trail.forEach((past, i) => d.set([...past.strain, past.pull, 0], 52 + 4 * i));
}
