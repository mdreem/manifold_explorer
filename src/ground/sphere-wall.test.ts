import { seeded } from "../math/random";
import { describe, expect, it } from "vitest";
import { determinant, orthogonalityError } from "../math/mat4";
import * as S3 from "../math/s3";
import { vec4 } from "../math/vec4";
import { type Walker, spawnWalker, stepCrowd } from "./ground";
import {
  SphereWall,
  type WallPose,
  dot3,
  poseFromFrame,
  turn,
  walk,
  wallFrame,
} from "./sphere-wall";

const C = vec4(0, 0, 0, 1) as S3.S3Point;
const RHOS = [0.1, 0.3, 0.5, 0.7, 0.95].map((f) => f * Math.PI);

describe("walking on the inner wall", () => {
  for (const rho of RHOS) {
    it(`walks all the way round and back to the start at ρ = ${(rho / Math.PI).toFixed(2)}π`, () => {
      const start: WallPose = { u: [0, 0, 1], t: [1, 0, 0], h: 0 };
      const p: WallPose = { u: [...start.u], t: [...start.t], h: 0 };
      // The great circle through the walker has length 2π·sin ρ (unit S³).
      const steps = 2000;
      const len = (2 * Math.PI * Math.sin(rho)) / steps;
      let far = 0;
      for (let i = 0; i < steps; i++) {
        walk(p, len, 0, rho);
        const f = wallFrame(p, rho);
        far = Math.max(
          far,
          S3.distance(S3.framePosition(f), S3.framePosition(wallFrame(start, rho))),
        );
        // Always on the wall, and up points at the centre.
        expect(S3.distance(S3.framePosition(f), C)).toBeCloseTo(rho, 9);
      }
      expect(far).toBeCloseTo(2 * rho > Math.PI ? 2 * Math.PI - 2 * rho : 2 * rho, 3);
      expect(dot3(p.u, start.u)).toBeCloseTo(1, 9);
      expect(dot3(p.t, start.t)).toBeCloseTo(1, 9);
    });
  }

  it("builds frames in SO(4) whose up points to the centre", () => {
    const p: WallPose = { u: [0.6, 0, 0.8], t: [0, 1, 0], h: 0.01 };
    for (const rho of RHOS) {
      const f = wallFrame(p, rho);
      expect(orthogonalityError(f)).toBeLessThan(1e-12);
      expect(determinant(f)).toBeCloseTo(1, 12);
      const up = S3.tangent(S3.framePosition(f), f.slice(4, 8));
      const toCentre = S3.log(S3.framePosition(f), C);
      expect(
        dot3([up[0], up[1], up[2]], [toCentre[0], toCentre[1], toCentre[2]]) + up[3] * toCentre[3],
      ).toBeGreaterThan(0);
      expect(S3.distance(S3.framePosition(f), C)).toBeCloseTo(rho - 0.01, 12);
    }
  });

  it("round-trips a pose through its frame (take-off and landing)", () => {
    const p: WallPose = { u: [0, 0.6, 0.8], t: [1, 0, 0], h: 0.02 };
    turn(p, 0.7);
    const q = poseFromFrame(wallFrame(p, 1.2), 1.2);
    expect(dot3(q.u, p.u)).toBeCloseTo(1, 10);
    expect(dot3(q.t, p.t)).toBeCloseTo(1, 10);
    expect(q.h).toBeCloseTo(0.02, 10);
  });
});

describe("crowd", () => {
  it("keeps agents apart while they wander", () => {
    const rnd = seeded(3);
    const params = { R: 15, rho: 0.6 * Math.PI, walkSpeed: 1.4, personal: 1.2 };
    const ground = new SphereWall(params.rho);
    // Start 40 agents bunched in one region to force encounters.
    const agents: Walker<WallPose>[] = Array.from({ length: 40 }, () =>
      spawnWalker(ground, rnd, 1.4),
    );
    for (const a of agents) {
      a.pose.u = [a.pose.u[0] * 0.15, a.pose.u[1] * 0.15, 1];
      const l = Math.hypot(...a.pose.u);
      a.pose.u = [a.pose.u[0] / l, a.pose.u[1] / l, a.pose.u[2] / l];
      a.pose.t = [1, 0, 0];
      a.pose.t = [
        1 - a.pose.u[0] * a.pose.u[0],
        -a.pose.u[0] * a.pose.u[1],
        -a.pose.u[0] * a.pose.u[2],
      ];
      const m = Math.hypot(...a.pose.t);
      a.pose.t = [a.pose.t[0] / m, a.pose.t[1] / m, a.pose.t[2] / m];
    }
    for (let i = 0; i < 120 * 30; i++) stepCrowd(ground, agents, [], params, 1 / 120, rnd);
    let closest = Infinity;
    for (let i = 0; i < agents.length; i++)
      for (let j = i + 1; j < agents.length; j++) {
        const d = Math.acos(Math.min(1, dot3(agents[i].pose.u, agents[j].pose.u)));
        closest = Math.min(closest, d * params.R * Math.sin(params.rho));
      }
    expect(closest).toBeGreaterThan(0.4);
  });
});
