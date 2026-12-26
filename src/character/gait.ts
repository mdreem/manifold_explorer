import type { PlayerMotion } from "../people/people";
import { METRES_PER_PHASE } from "../ground/ground";
import { bobAcceleration } from "./appearance";
import { type CharacterPose, HairSpring } from "./character";

/** From this speed on (m/s) the legs swing all the way. */
const FULL_STRIDE = 1.4;

/** How far the legs swing at a speed: 0 standing … 1. */
export const strideAt = (speed: number): number => Math.min(1, speed / FULL_STRIDE);

/** What the player's figure does, for the simple figure and for the realistic one. */
export interface Avatar {
  readonly pose: CharacterPose;
  readonly motion: PlayerMotion;
}

/** The same figure standing still, for viewers who asked for less motion. */
export const holdStill = ({ pose }: Avatar): Avatar => ({
  pose: { ...pose, phase: 0, stride: 0, headPitch: 0 },
  motion: { distance: 0, walk: 0, time: 0 },
});

/** The steps of the player, and the hair that follows them. */
export class Gait {
  private _speed = 0;
  private phase = 0;
  private stride = 0;
  /** 0 standing … 1 walking, eased, so the figure does not snap. */
  private walk = 0;
  private readonly hair = new HairSpring();

  /** Speed over the ground (m/s). */
  get speed(): number {
    return this._speed;
  }

  /** A step of `h` seconds at this speed; `turning`: to the right (rad/s). */
  step(h: number, speed: number, turning: number, airborne: boolean): void {
    this.phase += (speed * h) / METRES_PER_PHASE;
    this.stride = airborne ? 0 : strideAt(speed);
    this.ease(h);
    const bounce = airborne ? 0 : bobAcceleration(this.phase, this.stride, speed);
    this.hair.step(h, (speed - this._speed) / h, speed * turning, bounce);
    this._speed = speed;
  }

  /** A step of `h` seconds in the air: legs still, and the air stream blows the hair back. */
  glide(h: number, [right, , forward]: readonly number[]): void {
    this.stride = 0;
    this.ease(h);
    this.hair.step(h, 0.6 * forward, 0.6 * right, 0);
  }

  avatar(time: number): Avatar {
    return {
      pose: {
        phase: this.phase,
        stride: this.stride,
        headYaw: 0,
        headPitch: 0.04 * this.stride * Math.cos(2 * this.phase),
        hairBack: this.hair.back,
        hairSide: this.hair.side,
      },
      motion: { distance: this.phase * METRES_PER_PHASE, walk: this.walk, time },
    };
  }

  private ease(h: number): void {
    this.walk += (this.stride - this.walk) * (1 - Math.exp(-h / 0.08));
  }
}
