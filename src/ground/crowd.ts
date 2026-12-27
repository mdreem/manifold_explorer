import { bobAcceleration } from "../character/appearance";
import { type CharacterPose, HairSpring } from "../character/character";
import { strideAt } from "../character/gait";
import { seeded } from "../math/random";
import { type Ground, type Walker, spawnWalker, stepCrowd } from "./ground";

/** Room that everyone keeps free around them (m). */
const PERSONAL = 1.2;

/** The people who walk about by themselves. */
export class Crowd<P extends { h: number }> {
  private _people: Walker<P>[] = [];
  private readonly rnd = seeded(42);
  private readonly hair = new WeakMap<Walker<P>, HairSpring>();

  get people(): readonly Walker<P>[] {
    return this._people;
  }

  /** Lets people in or sends some away until there are `n`. */
  resize(ground: Ground<P>, count: number, speed: number, rnd = this.rnd): void {
    // Links and tours that glide can ask for half a person.
    const n = Math.max(0, Math.round(count));
    while (this._people.length < n) this._people.push(spawnWalker(ground, rnd, speed));
    this._people.length = n;
  }

  clear(): void {
    this._people = [];
  }

  /** `avoid`: others whom they walk around. `unit`: metres per unit of the space. */
  step(ground: Ground<P>, avoid: readonly P[], unit: number, h: number): void {
    stepCrowd(ground, this._people, avoid, { R: unit, personal: PERSONAL }, h, this.rnd);
    for (const p of this._people) {
      const bounce = bobAcceleration(p.phase, strideAt(p.speed), p.speed);
      this.hairOf(p).step(h, 0, p.speed * p.turnRate, bounce);
    }
  }

  /** How a simple figure of this person moves at a time (s). */
  poseOf(p: Walker<P>, time: number): CharacterPose {
    const stride = strideAt(p.speed);
    const seed = p.hue * 100;
    const hair = this.hairOf(p);
    return {
      phase: p.phase,
      stride,
      // Idle glances: slow, irregular head turns, different for everyone.
      headYaw: 0.5 * Math.sin(0.31 * time + seed) * Math.sin(0.13 * time + 0.7 * seed),
      headPitch:
        0.05 + 0.04 * stride * Math.cos(2 * p.phase) + 0.08 * Math.sin(0.23 * time + 1.3 * seed),
      hairBack: hair.back,
      hairSide: hair.side,
    };
  }

  private hairOf(p: Walker<P>): HairSpring {
    let spring = this.hair.get(p);
    if (!spring) this.hair.set(p, (spring = new HairSpring()));
    return spring;
  }
}
