import { FrameGround, type FramePose } from "../../ground/frame-ground";
import { Walk, type WalkPlace } from "../../ground/walk";
import { frameFromPose, parsePose, poseFromFrame, poseNumbers } from "../../math/canonical-pose";
import { type Mat4, determinant } from "../../math/mat4";
import { parseFrame } from "../../math/space";
import type { SpeedReadout } from "../../shell/case";
import type { ControlSet } from "../../shell/controls";
import type { InputFrame } from "../../shell/input";
import type { Simulation } from "../../shell/split-world";
import { decodeNumbers, encodeNumbers } from "../../shell/url-state";
import { travelReadout } from "../speed-readout";
import type { WalkingKnobs } from "./knobs";
import type { GroundWorld, WorldSetup } from "./world";

/** A flyer this far under the floor (m) comes from the room below and does not land. */
const DEPTH = 0.5;

const placeIn = (w: WorldSetup): WalkPlace<FramePose> => ({
  ground: new FrameGround(w.surface, w.terrain),
  unit: w.unit,
  start: { frame: w.start, h: 0 },
  startPitch: w.startPitch,
  ceiling: w.wrapHeight,
  depth: DEPTH / w.unit,
});

/** What a picture of the walk shows. */
export interface GroundWalk {
  readonly k: WalkingKnobs;
  readonly walk: Walk<FramePose>;
  /** The world; another object once a knob has changed it. */
  readonly world: WorldSetup;
}

/** Geodesic distance (units) of the far plane. In H³ a flight can lead so high that the ground needs more. */
export function farPlane({ world, walk }: GroundWalk): number {
  const height = world.surface.space.curvature < 0 ? Math.abs(walk.height) / world.unit : 0;
  return world.maxDistance + height;
}

/** Walking on a homogeneous ground in E³ or H³, closed up by a lattice: you and a crowd. */
export class GroundWalkSim<K extends WalkingKnobs> implements Simulation<K>, GroundWalk {
  k: K;
  private _world: WorldSetup;
  readonly walk: Walk<FramePose>;
  /** Which way round you are compared with the start: −1 as your mirror image. */
  private handed = 1;
  private readonly news: string[] = [];
  private readonly reached: string[] = [];

  constructor(private readonly made: GroundWorld<K>) {
    this.k = made.defaults;
    this._world = made.setup(this.k);
    this.walk = new Walk(placeIn(this._world));
    this.handed = this.handedness();
  }

  get world(): WorldSetup {
    return this._world;
  }

  controls(): ControlSet {
    return this.walk.controls();
  }

  reset(): void {
    this.walk.reset();
    this.handed = this.handedness();
  }

  benchmark(): void {
    this.walk.benchmark(this.k);
    this.handed = this.handedness();
  }

  readonly poseVersion = 1;

  /** [0, frame, height, pitch] on the ground, [2, canonical pose, pitch] in flight. */
  getPose(): string {
    const { flying, pose, height, pitch } = this.walk;
    if (flying) {
      const { space } = this._world.surface;
      const canonical = poseFromFrame({ space, unit: this._world.unit }, flying);
      return encodeNumbers([2, ...poseNumbers(canonical), pitch]);
    }
    return encodeNumbers([0, ...pose.frame, height, pitch]);
  }

  setPose(pose: string): boolean {
    const flight = this.parseFlight(pose);
    if (flight) {
      this.walk.fly(flight.frame, flight.pitch);
      return true;
    }
    const xs = decodeNumbers(pose, 19);
    const frame = xs && parseFrame(this._world.surface.space, xs.slice(1, 17));
    if (!frame) return false;
    const [height, pitch] = [xs[17], xs[18]];
    // Links from before the canonical form had the frame itself in flight too.
    if (xs[0] === 1) {
      this.walk.fly(frame, pitch);
      return true;
    }
    // Walking poses stand on or above the floor, inside the domain.
    const { ground, unit } = this.walk.place;
    const lifted = ground.bodyFrame({ frame, h: Math.max(0, height) / unit });
    const inside = ground.settle(ground.wrap(lifted));
    if (!inside.frame.every(Number.isFinite)) return false;
    this.walk.stand(inside, inside.h * unit, pitch);
    this.handed = this.handedness();
    return true;
  }

  /** A flight can lead far away, where the digits of a link do not hold a frame of H³. */
  private parseFlight(pose: string): { frame: Mat4; pitch: number } | undefined {
    const xs = decodeNumbers(pose, 14);
    const canonical = xs?.[0] === 2 ? parsePose(xs.slice(1, 13)) : undefined;
    if (!xs || !canonical) return undefined;
    const { space } = this._world.surface;
    const frame = frameFromPose({ space, unit: this._world.unit }, canonical);
    return frame.every(Number.isFinite) ? { frame, pitch: xs[13] } : undefined;
  }

  update(dt: number, input: InputFrame, k: K): void {
    const before = this.k;
    this.k = k;
    if (this.made.shapedBy.some((key) => k[key] !== before[key])) {
      this._world = this.made.setup(k);
      this.walk.moveTo(placeIn(this._world));
      this.handed = this.handedness();
    }
    const flew = this.walk.flying !== undefined;
    this.walk.update(dt, input, k);
    if (this.walk.flying && !flew) this.reached.push("flew");
    if (!this.walk.flying) this.watchHandedness();
  }

  status(): string {
    const flying = this.walk.flying ? " · flying" : "";
    const mirrored = this.handed < 0 ? " · mirrored" : "";
    return `Walked ${this.walk.walked.toFixed(0)} m${flying}${mirrored}`;
  }

  speed(): SpeedReadout {
    return travelReadout(this.walk.speed, this.k);
  }

  events(): string[] {
    return this.news.splice(0);
  }

  achieved(): string[] {
    return this.reached.splice(0);
  }

  private handedness(): number {
    return Math.sign(determinant(this.walk.pose.frame)) || 1;
  }

  /** On a mirror-glued floor, notices when you come back as your mirror image. */
  private watchHandedness(): void {
    const handed = this.handedness();
    if (handed === this.handed) return;
    this.handed = handed;
    if (handed < 0) this.reached.push("mirrored");
    this.news.push(
      handed < 0
        ? "You came back mirrored: your left and right are swapped compared with the start."
        : "Mirrored twice: you are the right way round again.",
    );
  }
}
