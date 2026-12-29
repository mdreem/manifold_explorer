import { type Avatar, Gait } from "../character/gait";
import { type Mat4, multiply } from "../math/mat4";
import type { Space } from "../math/space";
import { seeded } from "../math/random";
import { type ControlSet, FLOAT_LINES, FLY_LINES, WALK } from "../shell/controls";
import { applyLook } from "../shell/flight-step";
import type { InputFrame } from "../shell/input";
import { RUN_BOOST, easeVelocity, flyTarget } from "../shell/motion";
import { substeps } from "../shell/substeps";
import { Crowd } from "./crowd";
import type { Ground } from "./ground";

/** Longest simulation step (s). A frame is covered exactly, in steps no longer than this. */
const SIM_STEP = 1 / 60;
/** Upwards, in m/s. */
const JUMP_SPEED = 4.5;
const TAKE_OFF_SPEED = 4;
/**
 * Without gravity, holding the key for up or down moves you that way: how fast that grows (m/s²),
 * and to what.
 */
const LIFT = { acceleration: 4, most: 3 } as const;
/** Pitch of the camera (rad): at the start, and as far as it goes up and down. */
const PITCH = { start: 0.35, least: -0.5, most: 1.3 } as const;

/** The ground of a world, and what is special about walking there. Lengths are in its units. */
export interface WalkPlace<P> {
  readonly ground: Ground<P & { h: number }>;
  /** Metres per unit of the space. */
  readonly unit: number;
  /** Where you stand at first, and the camera's pitch there. */
  readonly start: P;
  readonly startPitch?: number;
  /** Height past which you are wrapped through the top or bottom of a closed space. */
  readonly ceiling?: number;
  /** A flyer who is this far under the ground has come from below and does not land. */
  readonly depth?: number;
}

/** The knobs it looks at. */
export interface WalkKnobs {
  readonly g: number;
  readonly crowd: number;
  readonly walkSpeed: number;
  readonly flySpeed: number;
}

/** A free body frame, moved by the space's own translations. */
/**
 * How far from the ground a flight may lead (curvature radii). The numbers that say where you are
 * in H³ grow like cosh of the distance: from about 18 radii on, their digits do not hold a place
 * any more, and the picture turns black. At 8, single precision on the graphics card still does.
 */
const ceilingOf = (space: Space): number => (space.curvature < 0 ? 8 : Infinity);

interface Flight {
  frame: Mat4;
  /** To the right, up and forward (m/s). */
  readonly velocity: number[];
}

/**
 * You on the ground of a world, walking, jumping and flying, among a crowd. All worlds with a
 * ground share this; what the ground looks like and how space bends there is up to `Ground`.
 */
export class Walk<P extends { h: number }> {
  readonly crowd = new Crowd<P>();
  private readonly gait = new Gait();
  private player: P;
  private flight?: Flight;
  /** Height above the ground (m), and how fast it grows. */
  private _height = 0;
  private climbing = 0;
  /** There is no gravity to bring you down. */
  private weightless = false;
  private _pitch: number;
  private _walked = 0;
  private _time = 0;

  constructor(private _place: WalkPlace<P>) {
    this.player = { ..._place.start };
    this._pitch = _place.startPitch ?? PITCH.start;
  }

  get place(): WalkPlace<P> {
    return this._place;
  }
  /** Where you stand, or stood when you took off. */
  get pose(): Readonly<P> {
    return this.player;
  }
  /** Your body's frame if you are flying. */
  get flying(): Mat4 | undefined {
    return this.flight?.frame;
  }
  /** Metres above the ground. */
  get height(): number {
    return this._height;
  }
  /** How far the camera looks down (rad). */
  get pitch(): number {
    return this._pitch;
  }
  /** Metres walked since the start. */
  get walked(): number {
    return this._walked;
  }
  /** Seconds since the world was opened. */
  get time(): number {
    return this._time;
  }
  /** Your speed (m/s), up and down included. */
  get speed(): number {
    return this.flight
      ? Math.hypot(...this.flight.velocity)
      : Math.hypot(this.gait.speed, this.climbing);
  }
  get body(): Mat4 {
    return this.flight?.frame ?? this._place.ground.bodyFrame(this.player);
  }
  get avatar(): Avatar {
    return this.gait.avatar(this._time);
  }

  controls(): ControlSet {
    if (this.flight)
      return { mode: "fly", lines: [...FLY_LINES, { actions: ["toggleFly"], label: "land" }] };
    const lines = this.weightless ? FLOAT_LINES : WALK.lines;
    return { mode: "walk", lines: [...lines, { actions: ["toggleFly"], label: "take off" }] };
  }

  /** The ground has changed its shape; everyone stays where they are on it. */
  reshape(place: WalkPlace<P>): void {
    this._place = place;
  }

  /** Everyone leaves for another ground: you to its start, the crowd for good. */
  moveTo(place: WalkPlace<P>): void {
    this._place = place;
    this.crowd.clear();
    this.reset();
  }

  /** Back to the start. */
  reset(): void {
    this.stand({ ...this._place.start }, 0, this._place.startPitch ?? PITCH.start);
    this._walked = 0;
  }

  benchmark(k: WalkKnobs): void {
    this.reset();
    this.crowd.clear();
    this.crowd.resize(this._place.ground, k.crowd, k.walkSpeed, seeded(1234));
  }

  /** Puts you on the ground, or `height` metres above it. */
  stand(pose: P, height: number, pitch: number): void {
    this.flight = undefined;
    this._height = Math.max(0, height);
    this.player = { ...pose, h: this._height / this._place.unit };
    this.climbing = 0;
    this.lookDown(pitch);
  }

  /** Puts you in the air. */
  fly(frame: Mat4, pitch: number): void {
    this.flight = { frame, velocity: [0, 0, 0] };
    this.lookDown(pitch);
  }

  update(dt: number, input: InputFrame, k: WalkKnobs): void {
    this.crowd.resize(this._place.ground, k.crowd, k.walkSpeed);
    this._time += dt;
    if (input.actions.has("toggleFly")) this.toggleFlight();
    if (this.flight) this.glide(this.flight, dt, input, k);
    else this.stroll(dt, input, k);
  }

  private lookDown(pitch: number): void {
    this._pitch = Math.max(PITCH.least, Math.min(PITCH.most, pitch));
  }

  private toggleFlight(): void {
    const { ground } = this._place;
    if (this.flight) {
      // Drop: back to a walker above the ground under us, falling.
      this.land(this.flight.frame);
    } else {
      this.flight = { frame: ground.bodyFrame(this.player), velocity: [0, TAKE_OFF_SPEED, 0] };
    }
  }

  private land(frame: Mat4): void {
    const { ground, unit } = this._place;
    const pose = ground.settle(ground.wrap(frame));
    this.stand(pose, pose.h * unit, this._pitch);
  }

  private glide(flight: Flight, dt: number, input: InputFrame, k: WalkKnobs): void {
    const { ground, unit, depth = Infinity } = this._place;
    const { velocity } = flight;
    const target = flyTarget(input, k.flySpeed);
    // Rotations about the origin are the same matrices in all spaces.
    let f = applyLook(flight.frame, input.look);
    let landed = false;
    substeps(dt, SIM_STEP, (h) => {
      if (landed) return;
      easeVelocity(velocity, target, h);
      const [right, up, back] = [velocity[0], velocity[1], -velocity[2]].map((v) => (v * h) / unit);
      const next = ground.wrap(multiply(f, ground.space.translation(right, up, back)));
      const before = ground.settle(f).h;
      const under = ground.settle(next).h;
      if (Math.abs(under) > ceilingOf(ground.space) && Math.abs(under) > Math.abs(before)) {
        velocity.fill(0);
        return;
      }
      f = next;
      this.crowd.step(ground, [], unit, h);
      this.gait.glide(h, velocity);
      // Touching the ground from above lands, but not while still rising from a take-off: that
      // starts at height 0. Checked every step, so a fast dive cannot pass through the ground. Your
      // own up is no measure of rising where a straight line comes down again, as over a bowl.
      this._height = under * unit;
      landed = under <= 0 && under > -depth && (velocity[1] <= 0.5 || before > 0);
    });
    flight.frame = ground.space.reorthonormalize(f);
    if (landed) this.stand(ground.settle(f), 0, this._pitch);
  }

  private stroll(dt: number, input: InputFrame, k: WalkKnobs): void {
    const { ground, unit, ceiling = Infinity } = this._place;
    const [yaw, pitch] = input.look;
    ground.turn(this.player, yaw);
    this.lookDown(this._pitch - pitch);
    const top = k.walkSpeed * (input.boost ? RUN_BOOST : 1);
    const [right, up, forward] = input.move;
    const speed = Math.hypot(forward, right) * top;
    if (up > 0 && k.g > 0 && this._height <= 0) this.climbing = JUMP_SPEED;
    this.weightless = k.g === 0;
    if (up !== 0 && this.weightless) {
      const way = Math.sign(up);
      this.climbing = way * Math.min(way * this.climbing + LIFT.acceleration * dt, LIFT.most);
    }
    substeps(dt, SIM_STEP, (h) => {
      ground.walk(this.player, (forward * top * h) / unit, (right * top * h) / unit);
      this.rise(h, k.g);
      this.player.h = this._height / unit;
      if (Math.abs(this.player.h) > ceiling) {
        // Through the top or bottom of a closed space: back in through the other side.
        this.player = ground.settle(ground.wrap(ground.bodyFrame(this.player)));
        this._height = this.player.h * unit;
      }
      this._walked += speed * h;
      this.gait.step(h, speed, yaw / Math.max(dt, 1e-3), this._height !== 0);
      this.crowd.step(ground, [this.player], unit, h);
    });
  }

  private rise(h: number, g: number): void {
    const before = this._height;
    this._height += this.climbing * h;
    this.climbing -= g * h;
    // Land when coming down onto the ground from above.
    if (this._height <= 0 && before >= 0 && this.climbing <= 0) {
      this._height = 0;
      this.climbing = 0;
    }
  }
}
