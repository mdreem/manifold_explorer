import {
  type Mat4,
  determinant,
  fromColumns,
  identity,
  multiply,
  transformVec,
} from "../math/mat4";
import { FLAT, HYPERBOLIC, type Space } from "../math/space";
import { type Vec4, vec4 } from "../math/vec4";
import type { Ground, Relative } from "./ground";
import type { Terrain } from "./terrain";

/**
 * Grounds that are homogeneous surfaces with a group of isometries of the whole space acting
 * along them: a plane in E³ and a horosphere in H³ (the inner sphere wall of S³ has its own
 * code in cases/s3-world/wall.ts). A pose is the walker's frame on the ground (columns right,
 * up, back, position) and its height. Walking is frame ← frame · slide(forward, right), where
 * slide is a fixed isometry in local coordinates that keeps the surface; it moves along a
 * surface geodesic, so the heading is parallel-transported. After each step the frame is
 * settled back onto the surface (rounding) and, in a closed space, wrapped into the domain.
 */
export interface FramePose {
  frame: Mat4;
  h: number;
}

export interface Surface {
  readonly space: Space;
  /** The surface isometry moving the local origin `forward` and `right` (local coordinates). */
  slide(forward: number, right: number): Mat4;
  /** The ground frame under a body frame, and the body's height above it. */
  settle(m: Mat4): FramePose;
  /** The isometry of a closed ground's group that brings a frame back into the domain. */
  wrap(m: Mat4): Mat4;
  /** Images of a point under the group elements near the identity (the point itself first). */
  images(p: Vec4): Vec4[];
  /** A random ground frame. */
  place(rnd: () => number): Mat4;
}

const position = (m: Mat4): Vec4 => vec4(m[12], m[13], m[14], m[15]);

/** Rotation about local up (y) turning forward (−z) towards right (+x) by a. */
export function turnRight(a: number): Mat4 {
  const c = Math.cos(a),
    s = Math.sin(a);
  return fromColumns(vec4(c, 0, s, 0), vec4(0, 1, 0, 0), vec4(-s, 0, c, 0), vec4(0, 0, 0, 1));
}

export class FrameGround implements Ground<FramePose> {
  readonly space: Space;
  /** `terrain`: bumps on the surface. Poses stay on the smooth surface; bodies do not. */
  constructor(
    readonly surface: Surface,
    private readonly terrain?: Terrain,
  ) {
    this.space = surface.space;
  }

  bodyFrame(p: FramePose): Mat4 {
    const rise = this.terrain?.rise(position(p.frame)) ?? 0;
    return multiply(p.frame, this.space.translation(0, p.h + rise, 0));
  }

  /** The pose of a body frame; its height is the one above the bumps. */
  settle(m: Mat4): FramePose {
    const { frame, h } = this.surface.settle(m);
    return { frame, h: h - (this.terrain?.rise(position(frame)) ?? 0) };
  }

  /** Puts a body frame (after a jump, or wrapped) back into a pose. */
  fromBody(m: Mat4): FramePose {
    const w = this.surface.wrap(m);
    return this.settle(multiply(w, m));
  }

  walk(p: FramePose, forward: number, right: number): void {
    const f = multiply(p.frame, this.surface.slide(forward, right));
    const s = this.surface.settle(multiply(this.surface.wrap(f), f));
    p.frame = s.frame;
  }

  turn(p: FramePose, a: number): void {
    p.frame = multiply(p.frame, turnRight(a));
  }

  relative(a: FramePose, b: FramePose): Relative {
    const inv = this.space.inverse(a.frame);
    let best: Relative = { right: 1, ahead: 0, dist: Infinity };
    for (const q of this.surface.images(position(b.frame))) {
      const l = transformVec(inv, q);
      const dist = this.space.distanceFromOrigin(l);
      if (dist < best.dist) {
        const n = Math.hypot(l[0], l[2]) || 1;
        best = { right: l[0] / n, ahead: -l[2] / n, dist };
      }
    }
    return best;
  }

  spawn(rnd: () => number): FramePose {
    return { frame: this.surface.place(rnd), h: 0 };
  }
}

/** Orthonormal (right, up, back) with the given up and position, keeping the frame's handedness. */
function rebuild(space: Space, m: Mat4, pos: Vec4, up: Vec4): Mat4 {
  const g = (a: Vec4, b: Vec4) =>
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2] - (space.curvature < 0 ? a[3] * b[3] : 0);
  const proj = (v: Vec4, onto: Vec4[]): Vec4 => {
    let r = vec4(v[0], v[1], v[2], v[3]);
    for (const o of onto) {
      const c = g(r, o) / g(o, o);
      r = vec4(r[0] - c * o[0], r[1] - c * o[1], r[2] - c * o[2], r[3] - c * o[3]);
    }
    const l = Math.sqrt(Math.abs(g(r, r)));
    return vec4(r[0] / l, r[1] / l, r[2] / l, r[3] / l);
  };
  // In E³ tangent vectors have w = 0 and the position is not part of the metric.
  const tangentOf = (v: Vec4): Vec4 =>
    space.curvature === 0 ? vec4(v[0], v[1], v[2], 0) : proj(v, [pos]);
  const back = proj(tangentOf(vec4(m[8], m[9], m[10], m[11])), [up]);
  const right = proj(tangentOf(vec4(m[0], m[1], m[2], m[3])), [up, back]);
  const out = fromColumns(right, up, back, pos);
  // Keep the handedness the frame had (a mirror-image walker stays one): fix right's sign.
  if (Math.sign(determinant(out)) !== Math.sign(determinant(m)))
    return fromColumns(vec4(-right[0], -right[1], -right[2], -right[3]), up, back, pos);
  return out;
}

// ---- E³: a horizontal floor in a closed flat universe -------------------------------------

export interface FlatFloorOptions {
  /** World axis that points up (0 x, 1 y, 2 z). */
  readonly up: 0 | 1 | 2;
  /** The closed universe's pairings, as in cases/closed/quotients.ts. */
  readonly wrap: (m: Mat4) => Mat4;
  /** Group elements near the identity (for nearest images). */
  readonly near: readonly Mat4[];
  /** Side of the square region that places land in. */
  readonly size: number;
}

/** The frame at the origin with local up along the world axis `up`. */
export function baseFrame(up: 0 | 1 | 2): Mat4 {
  const e = (i: number) => vec4(i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0, 0);
  if (up === 1) return identity();
  if (up === 2) return fromColumns(e(0), e(2), vec4(0, -1, 0, 0), vec4(0, 0, 0, 1));
  return fromColumns(vec4(0, -1, 0, 0), e(0), e(2), vec4(0, 0, 0, 1));
}

export function flatFloor(o: FlatFloorOptions): Surface {
  const U = baseFrame(o.up);
  const upVec = vec4(U[4], U[5], U[6], 0);
  const across = [0, 1, 2].filter((i) => i !== o.up);
  return {
    space: FLAT,
    slide: (forward, right) => FLAT.translation(right, 0, -forward),
    settle(m) {
      const p = position(m);
      const h = p[0] * upVec[0] + p[1] * upVec[1] + p[2] * upVec[2];
      const foot = vec4(p[0] - h * upVec[0], p[1] - h * upVec[1], p[2] - h * upVec[2], 1);
      return { frame: rebuild(FLAT, m, foot, upVec), h };
    },
    wrap: o.wrap,
    images: (p) => o.near.map((g) => transformVec(g, p)),
    place(rnd) {
      const pos = [0, 0, 0];
      for (const i of across) pos[i] = (rnd() - 0.5) * o.size;
      const t = multiply(FLAT.translation(pos[0], pos[1], pos[2]), U);
      return multiply(t, turnRight(2 * Math.PI * rnd()));
    },
  };
}

// ---- H³: a horosphere, closed up into a cusp torus -----------------------------------------

/** Minkowski form ⟨a, b⟩ = ax bx + ay by + az bz − aw bw. */
const mink = (a: Vec4, b: Vec4) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] - a[3] * b[3];

/**
 * The parabolic isometry of H³ fixing the ideal point ξ (a null vector with ⟨ξ, e_w⟩ = −1)
 * that slides the horosphere through e_w by the vector v ⊥ ξ, e_w:
 * T = I + N + N²/2 with N p = ξ⟨v, p⟩ − v⟨ξ, p⟩ (nilpotent, N³ = 0), so T e_w = e_w + v + ½|v|²ξ.
 */
export function parabolic(xi: Vec4, v: Vec4): Mat4 {
  const N = (p: Vec4): Vec4 => {
    const a = mink(v, p),
      b = mink(xi, p);
    return vec4(
      xi[0] * a - v[0] * b,
      xi[1] * a - v[1] * b,
      xi[2] * a - v[2] * b,
      xi[3] * a - v[3] * b,
    );
  };
  const cols = [0, 1, 2, 3].map((i) => {
    const e = vec4(i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0, i === 3 ? 1 : 0);
    const n1 = N(e);
    const n2 = N(n1);
    return vec4(
      e[0] + n1[0] + 0.5 * n2[0],
      e[1] + n1[1] + 0.5 * n2[1],
      e[2] + n1[2] + 0.5 * n2[2],
      e[3] + n1[3] + 0.5 * n2[3],
    );
  });
  return fromColumns(cols[0], cols[1], cols[2], cols[3]);
}

export interface HorosphereOptions {
  /** "inside": standing in the horoball, the ground curves up (a bowl that never closes);
   * "outside": standing outside it, the ground falls away (a planet that never ends). */
  readonly side: "inside" | "outside";
  /** Side of the square lattice of parabolics that closes the horosphere into a torus. */
  readonly size: number;
}

/**
 * The horosphere through e_w centred at ξ = e_w ± e_y. Up is +y in the starting frame: towards
 * ξ when standing inside the horoball, away from it outside. Height is the Busemann function.
 * Positions on the horosphere have flat coordinates (x, z) = the point's x and z there.
 * The lattice T(iL, jL) of parabolics closes it into a torus (the cusp of a hyperbolic
 * manifold) and keeps the matrices bounded.
 */
export function horosphere(o: HorosphereOptions): Surface & { xi: Vec4 } {
  const sigma = o.side === "inside" ? 1 : -1;
  const xi = vec4(0, sigma, 0, 1);
  const L = o.size;
  const shift = (x: number, z: number) => parabolic(xi, vec4(x, 0, z, 0));
  const near = [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => shift(i * L, j * L)));
  near.sort((a, b) => Math.abs(a[12]) + Math.abs(a[14]) - Math.abs(b[12]) - Math.abs(b[14]));
  return {
    space: HYPERBOLIC,
    xi,
    // In a ground frame ξ sits at e_w + σe_y, so the local slide is the same parabolic.
    slide: (forward, right) => shift(right, -forward),
    settle(m) {
      const p = position(m);
      const D = -mink(p, xi);
      const s = -Math.log(D); // signed distance towards ξ
      const e = Math.exp(s);
      const k = (1 - e * e) / 2;
      const q = vec4(
        e * p[0] + k * xi[0],
        e * p[1] + k * xi[1],
        e * p[2] + k * xi[2],
        e * p[3] + k * xi[3],
      );
      // Unit normal at q towards ξ: ξ − q (⟨ξ, q⟩ = −1).
      const up = vec4(
        sigma * (xi[0] - q[0]),
        sigma * (xi[1] - q[1]),
        sigma * (xi[2] - q[2]),
        sigma * (xi[3] - q[3]),
      );
      return { frame: rebuild(HYPERBOLIC, m, q, up), h: sigma * s };
    },
    wrap(m) {
      // On the horosphere the flat coordinates are (x, z) / D.
      const p = position(m);
      const D = -mink(p, xi);
      const i = Math.round(p[0] / D / L),
        j = Math.round(p[2] / D / L);
      return i === 0 && j === 0 ? identity() : shift(-i * L, -j * L);
    },
    images: (p) => near.map((g) => transformVec(g, p)),
    place(rnd) {
      const t = shift((rnd() - 0.5) * L, (rnd() - 0.5) * L);
      return multiply(t, turnRight(2 * Math.PI * rnd()));
    },
  };
}

/** The lattice translations of a horosphere torus within `n` steps, for drawing copies. */
export function horosphereCopies(xi: Vec4, L: number, n: number): Mat4[] {
  const out: Mat4[] = [];
  for (let i = -n; i <= n; i++)
    for (let j = -n; j <= n; j++) out.push(parabolic(xi, vec4(i * L, 0, j * L, 0)));
  return out;
}
