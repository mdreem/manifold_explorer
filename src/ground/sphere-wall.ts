import type { Ground, Relative } from "./ground";
import type { Terrain } from "./terrain";
import { fromColumns } from "../math/mat4";
import { SPHERICAL } from "../math/space";
import * as S3 from "../math/s3";
import { cross3, scale, vec4 } from "../math/vec4";

/**
 * Life on the inner wall of a geodesic sphere in S³ (unit radius; callers divide metres by R).
 *
 * The sphere has centre c = e_w and radius ρ. Its points are cos ρ·c + sin ρ·(u, 0) with u on
 * the unit 2-sphere, so a position on the wall is just u ∈ S², and walking is a rotation of S²,
 * that is, an isometry of S³ fixing c. "Up" points to c, "down" away from it (towards −c):
 * the inner wall of the ball around c is the outer surface of a planet of radius π − ρ
 * around −c.
 */
export type Vec3 = [number, number, number];

export const dot3 = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const norm3 = (a: Vec3): Vec3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const comb = (a: Vec3, s: number, b: Vec3, t: number): Vec3 => [
  a[0] * s + b[0] * t,
  a[1] * s + b[1] * t,
  a[2] * s + b[2] * t,
];

/** A walker's place on the wall: position u ∈ S², heading t ⊥ u, height h above the ground. */
export interface WallPose {
  u: Vec3;
  t: Vec3;
  h: number;
}

/** Right-hand side direction on S² at u for heading t: the frame's right column (wallFrame). */
export function sideOf(p: WallPose): Vec3 {
  return cross(p.u, p.t);
}

/**
 * Moves along the great circle of S² in direction d (unit, ⊥ u) by angle a, carrying the
 * heading along by parallel transport: its component along d turns with the circle, the
 * rest is unchanged.
 */
export function moveOnSphere(p: WallPose, d: Vec3, a: number): void {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const along = dot3(p.t, d);
  const rest = comb(p.t, 1, d, -along);
  const u = comb(p.u, c, d, s);
  const dNew = comb(p.u, -s, d, c);
  p.u = norm3(u);
  p.t = norm3(comb(rest, 1, dNew, along));
  // Keep t exactly tangent.
  p.t = norm3(comb(p.t, 1, p.u, -dot3(p.t, p.u)));
}

/** Turns the heading by angle a about u (positive turns towards the right). */
export function turn(p: WallPose, a: number): void {
  const side = sideOf(p);
  p.t = norm3(comb(p.t, Math.cos(a), side, Math.sin(a)));
}

/** Walks `forward` and `right` (unit-sphere lengths along the wall's own radius sin ρ = 1). */
export function walk(p: WallPose, forward: number, right: number, rho: number): void {
  const len = Math.hypot(forward, right);
  if (len < 1e-15) return;
  const side = sideOf(p);
  const d = norm3(comb(p.t, forward / len, side, right / len));
  // A distance s along the wall is an angle s / sin ρ on S².
  moveOnSphere(p, d, len / Math.sin(rho));
}

/**
 * The S³ frame (right, up, back, position) of a walker at height h on the wall of radius ρ.
 * Up is the tangent pointing to the centre c = e_w.
 */
export function wallFrame(p: WallPose, rho: number): S3.S3Isometry {
  const r = rho - p.h;
  const cr = Math.cos(r);
  const sr = Math.sin(r);
  const pos = vec4(sr * p.u[0], sr * p.u[1], sr * p.u[2], cr);
  const up = vec4(-cr * p.u[0], -cr * p.u[1], -cr * p.u[2], sr);
  const back = vec4(-p.t[0], -p.t[1], -p.t[2], 0);
  // det(right, up, back, pos) = +1 needs right = −cross3(up, back, pos).
  const right = scale(cross3(up, back, pos), -1);
  return fromColumns(right, up, back, pos) as S3.S3Isometry;
}

/** Inverse of wallFrame for landing: pose under the point p with heading from `forward`. */
export function poseFromFrame(f: S3.S3Isometry, rho: number): WallPose {
  const p = S3.framePosition(f);
  // At the very centre every direction leads down.
  const middle = Math.hypot(p[0], p[1], p[2]) < 1e-9;
  const u: Vec3 = middle ? [0, 0, 1] : norm3([p[0], p[1], p[2]]);
  const r = Math.atan2(Math.hypot(p[0], p[1], p[2]), p[3]);
  const fwd: Vec3 = [-f[8], -f[9], -f[10]];
  let t = comb(fwd, 1, u, -dot3(fwd, u));
  if (Math.hypot(t[0], t[1], t[2]) < 1e-6) {
    const up: Vec3 = [f[4], f[5], f[6]];
    t = comb(up, 1, u, -dot3(up, u));
  }
  if (Math.hypot(t[0], t[1], t[2]) < 1e-6) t = norm3(cross(u, [0.3, 0.5, 0.8]));
  return { u, t: norm3(t), h: rho - r };
}

function randomUnit(rnd: () => number): Vec3 {
  const z = 2 * rnd() - 1;
  const a = 2 * Math.PI * rnd();
  const s = Math.sqrt(1 - z * z);
  return [s * Math.cos(a), s * Math.sin(a), z];
}

/** The inner wall of the sphere of radius ρ about c = e_w, as a Ground for the shared walkers. */
export class SphereWall implements Ground<WallPose> {
  readonly space = SPHERICAL;
  /** `terrain`: bumps on the wall. Poses stay on the smooth sphere; bodies do not. */
  constructor(
    readonly rho: number,
    private readonly terrain?: Terrain,
  ) {}

  private rise({ u }: WallPose): number {
    return this.terrain?.rise(vec4(u[0], u[1], u[2], 0)) ?? 0;
  }

  bodyFrame(p: WallPose): S3.S3Isometry {
    return wallFrame({ ...p, h: p.h + this.rise(p) }, this.rho);
  }

  /** The pose under a body frame; its height is the one above the bumps. */
  settle(m: S3.S3Isometry): WallPose {
    const p = poseFromFrame(m, this.rho);
    return { ...p, h: p.h - this.rise(p) };
  }

  wrap(m: S3.S3Isometry): S3.S3Isometry {
    return m;
  }

  walk(p: WallPose, forward: number, right: number): void {
    walk(p, forward, right, this.rho);
  }

  turn(p: WallPose, a: number): void {
    turn(p, a);
  }

  relative(a: WallPose, b: WallPose): Relative {
    const u = a.u;
    const o = b.u;
    // Angle on S², times the wall's radius sin ρ.
    const angle = Math.atan2(Math.hypot(...cross(u, o)), dot3(u, o));
    const toward = norm3(comb(o, 1, u, -dot3(u, o)));
    return {
      right: dot3(toward, sideOf(a)),
      ahead: dot3(toward, a.t),
      dist: angle * Math.sin(this.rho),
    };
  }

  spawn(rnd: () => number): WallPose {
    const u = randomUnit(rnd);
    const t = norm3(cross(u, randomUnit(rnd)));
    return { u, t, h: 0 };
  }
}
