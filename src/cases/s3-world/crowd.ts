import { type Vec3, type WallPose, cross, dot3, norm3, sideOf, turn, walk } from "./wall";

/** A computer-controlled walker. */
export interface Agent {
  pose: WallPose;
  speed: number;
  /** Current turn rate (rad/s), a slow random walk: wandering. */
  turnRate: number;
  /** Gait phase for the limb swing. */
  phase: number;
  hue: number;
}

export interface CrowdParams {
  /** All lengths in metres; R the radius of S³, rho the wall radius (angle). */
  readonly R: number;
  readonly rho: number;
  readonly walkSpeed: number;
  /** Personal space radius in metres. */
  readonly personal: number;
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

function randomUnit(rnd: () => number): Vec3 {
  const z = 2 * rnd() - 1;
  const a = 2 * Math.PI * rnd();
  const s = Math.sqrt(1 - z * z);
  return [s * Math.cos(a), s * Math.sin(a), z];
}

export function spawnAgent(rnd: () => number, walkSpeed: number): Agent {
  const u = randomUnit(rnd);
  const t = norm3(cross(u, randomUnit(rnd)));
  return {
    pose: { u, t, h: 0 },
    speed: walkSpeed * (0.7 + 0.6 * rnd()),
    turnRate: 0,
    phase: 2 * Math.PI * rnd(),
    hue: rnd(),
  };
}

/** Angle on S² between two wall positions. */
function angleBetween(a: Vec3, b: Vec3): number {
  return Math.atan2(Math.hypot(...cross(a, b)), dot3(a, b));
}

/**
 * One fixed step of the crowd: wander (random turn rate), steer away from neighbours and the
 * avoid-points (the player), push apart on contact, walk. O(n²), fine for a few hundred.
 */
export function stepCrowd(
  agents: Agent[],
  avoid: readonly Vec3[],
  p: CrowdParams,
  h: number,
  rnd: () => number,
): void {
  const wallRadius = p.R * Math.sin(p.rho); // metres per radian on S²
  const personal = p.personal / wallRadius;
  const contact = (0.6 * p.personal) / wallRadius;
  for (const a of agents) {
    a.turnRate += (rnd() - 0.5) * 3 * h - a.turnRate * 0.5 * h;
    a.turnRate = Math.max(-1, Math.min(1, a.turnRate));
    let steer = a.turnRate;
    const side = sideOf(a.pose);
    const others = [...agents.map((b) => (b === a ? null : b.pose.u)), ...avoid];
    for (const o of others) {
      if (!o) continue;
      const d = angleBetween(a.pose.u, o);
      if (d > personal || d < 1e-9) continue;
      const toward = norm3([
        o[0] - a.pose.u[0] * dot3(a.pose.u, o),
        o[1] - a.pose.u[1] * dot3(a.pose.u, o),
        o[2] - a.pose.u[2] * dot3(a.pose.u, o),
      ]);
      const ahead = dot3(toward, a.pose.t);
      const weight = (1 - d / personal) * (ahead > -0.2 ? 4 : 1);
      steer -= Math.sign(dot3(toward, side) || 1) * weight;
      if (d < contact) {
        // Hard contact: step back along the line joining them.
        const away: Vec3 = [-toward[0], -toward[1], -toward[2]];
        const saved = a.pose.t;
        a.pose.t = away;
        walk(a.pose, (contact - d) * 0.5 * Math.sin(p.rho), 0, p.rho);
        a.pose.t = norm3([
          saved[0] - a.pose.u[0] * dot3(saved, a.pose.u),
          saved[1] - a.pose.u[1] * dot3(saved, a.pose.u),
          saved[2] - a.pose.u[2] * dot3(saved, a.pose.u),
        ]);
      }
    }
    turn(a.pose, Math.max(-2.5, Math.min(2.5, steer)) * h);
    walk(a.pose, (a.speed * h) / p.R, 0, p.rho);
    a.phase += (a.speed * h) / 0.7;
  }
}
