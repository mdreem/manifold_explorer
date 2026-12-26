import type { Mat4 } from "../math/mat4";
import type { Space } from "../math/space";

/**
 * Ground to walk on, in any of the three constant-curvature spaces. The walkers' code (crowd,
 * player, characters) only talks to this interface; each ground knows its own geometry:
 * the inner wall of a sphere in S³, a horosphere in H³, the floor of a flat closed universe.
 *
 * All lengths are in units of the space (metres / R).
 */
export interface Ground<P extends { h: number }> {
  readonly space: Space;
  /** The walker's body frame (columns right, up, back, position): on the ground, lifted by h. */
  bodyFrame(p: P): Mat4;
  /** Walk along the ground; the heading is carried along by parallel transport. */
  walk(p: P, forward: number, right: number): void;
  /** Turn about the local up; positive turns to the right. */
  turn(p: P, a: number): void;
  /** Where b stands as seen from a, along the ground: nearest image in a closed space. */
  relative(a: P, b: P): Relative;
  /** A random place and heading on the ground. */
  spawn(rnd: () => number): P;
}

export interface Relative {
  /** Unit direction towards b in a's ground plane: to the right and ahead. */
  readonly right: number;
  readonly ahead: number;
  /** Distance (units). */
  readonly dist: number;
}

/** Metres walked per radian of gait phase. */
export const METRES_PER_PHASE = 0.7;

/** A computer-controlled walker. */
export interface Walker<P> {
  pose: P;
  speed: number;
  /** Current turn rate (rad/s), a slow random walk: wandering. */
  turnRate: number;
  /** Gait phase for the limb swing. */
  phase: number;
  hue: number;
}

export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function spawnWalker<P extends { h: number }>(
  ground: Ground<P>,
  rnd: () => number,
  walkSpeed: number,
): Walker<P> {
  const pose = ground.spawn(rnd);
  return {
    pose,
    speed: walkSpeed * (0.7 + 0.6 * rnd()),
    turnRate: 0,
    phase: 2 * Math.PI * rnd(),
    hue: rnd(),
  };
}

export interface CrowdParams {
  /** Metres per unit of the space. */
  readonly R: number;
  /** Personal space radius in metres. */
  readonly personal: number;
}

/**
 * One fixed step of the crowd: wander (random turn rate), steer away from neighbours and the
 * avoid-poses (the player), push apart on contact, walk. O(n²), fine for a few hundred.
 */
export function stepCrowd<P extends { h: number }>(
  ground: Ground<P>,
  agents: Walker<P>[],
  avoid: readonly P[],
  p: CrowdParams,
  h: number,
  rnd: () => number,
): void {
  const personal = p.personal / p.R;
  const contact = 0.6 * personal;
  for (const a of agents) {
    // A random kick grows with √h, not h: then the wander is the same however a second is cut
    // into steps (a Wiener increment; the factor keeps what a step of 1/60 s gave).
    a.turnRate += (rnd() - 0.5) * 3 * Math.sqrt(h / 60) - a.turnRate * 0.5 * h;
    a.turnRate = Math.max(-1, Math.min(1, a.turnRate));
    let steer = a.turnRate;
    const others = [...agents.map((b) => (b === a ? null : b.pose)), ...avoid];
    for (const o of others) {
      if (!o) continue;
      const rel = ground.relative(a.pose, o);
      const d = rel.dist;
      if (d > personal || d < 1e-9) continue;
      const weight = (1 - d / personal) * (rel.ahead > -0.2 ? 4 : 1);
      steer -= Math.sign(rel.right || 1) * weight;
      if (d < contact) {
        // Hard contact: step back along the line joining them, keeping the heading.
        const push = (contact - d) * 0.5;
        ground.walk(a.pose, -rel.ahead * push, -rel.right * push);
      }
    }
    ground.turn(a.pose, Math.max(-2.5, Math.min(2.5, steer)) * h);
    ground.walk(a.pose, (a.speed * h) / p.R, 0);
    a.phase += (a.speed * h) / METRES_PER_PHASE;
  }
}
