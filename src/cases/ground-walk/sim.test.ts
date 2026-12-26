import { describe, expect, it } from "vitest";
import { determinant } from "../../math/mat4";
import { IDLE_INPUT } from "../../shell/case-host";
import type { InputFrame } from "../../shell/input";
import { HOROSPHERE } from "./horosphere";
import { GroundWalkSim } from "./sim";
import { TORUS_FLOOR } from "./torus";

const FORWARD: InputFrame = { ...IDLE_INPUT, move: [0, 0, 1], boost: true };
const TOGGLE: InputFrame = { ...IDLE_INPUT, actions: new Set(["toggleFly"]) };
const torus = { ...TORUS_FLOOR.defaults, crowd: 2, size: 8 };

describe("walking in a closed flat universe", () => {
  it("brings you back to where you started after one side of the cube", () => {
    const sim = new GroundWalkSim(TORUS_FLOOR);
    sim.update(0, IDLE_INPUT, torus);
    const start = sim.walk.pose.frame;
    const metres = torus.walkSpeed * 3;
    for (let i = 0; i < 80; i++) sim.update(torus.size / metres / 80, FORWARD, torus);
    expect(sim.walk.walked).toBeCloseTo(torus.size, 6);
    for (let i = 0; i < 16; i++) expect(sim.walk.pose.frame[i]).toBeCloseTo(start[i], 6);
  });

  it("mirrors you on the Klein-bottle floor, says so, and mirrors you back", () => {
    const sim = new GroundWalkSim(TORUS_FLOOR);
    const klein = { ...torus, space: "mirror-flip" } as const;
    const seen: string[] = [];
    // One of the two directions leads through the mirrored edge.
    for (const move of [
      [0, 0, 1],
      [1, 0, 0],
    ] as const)
      for (let i = 0; i < 240; i++) {
        sim.update(1 / 60, { ...FORWARD, move: [...move] }, klein);
        for (const a of sim.achieved()) seen.push(a);
        expect(/mirrored/.test(sim.status())).toBe(determinant(sim.walk.pose.frame) < 0);
      }
    expect(seen).toContain("mirrored");
    expect(sim.events()[0]).toMatch(/left and right are swapped/);
  });

  it("leads through the ceiling to the floor above when there is no gravity", () => {
    const sim = new GroundWalkSim(TORUS_FLOOR);
    const k = { ...torus, g: 0 };
    const heights: number[] = [];
    for (let i = 0; i < 60 * 6; i++) {
      sim.update(1 / 60, { ...IDLE_INPUT, move: [0, 1, 0] }, k);
      heights.push(sim.walk.height);
    }
    expect(Math.max(...heights)).toBeLessThanOrEqual(torus.size / 2 + 0.1);
    expect(Math.min(...heights)).toBeLessThan(-torus.size / 4);
  });

  it("starts afresh in another universe, and only then", () => {
    const sim = new GroundWalkSim(TORUS_FLOOR);
    sim.update(0.5, FORWARD, torus);
    const { world } = sim;
    sim.update(0, IDLE_INPUT, { ...torus, crowd: 5, fog: 0.05 });
    expect(sim.world).toBe(world);
    expect(sim.walk.walked).toBeGreaterThan(1);
    sim.update(0, IDLE_INPUT, { ...torus, space: "half-turn" });
    expect(sim.world).not.toBe(world);
    expect(sim.walk.walked).toBe(0);
  });
});

describe("a link into a walking world", () => {
  for (const [name, make] of [
    ["torus", () => new GroundWalkSim(TORUS_FLOOR)],
    ["horosphere", () => new GroundWalkSim(HOROSPHERE)],
  ] as const)
    it(`${name}: brings you back, on foot and in the air, and is refused without directions`, () => {
      const sim = make();
      sim.walk.update(0.7, { ...FORWARD, look: [0.4, 0.1, 0] }, sim.k);
      for (const input of [IDLE_INPUT, TOGGLE]) {
        sim.walk.update(0.05, input, sim.k);
        const other = make();
        expect(other.setPose(sim.getPose())).toBe(true);
        const [a, b] = [sim, other].map((s) => s.getPose().split("_").map(Number));
        a.forEach((x, i) => expect(b[i]).toBeCloseTo(x, 4));
      }
      const pose = sim.getPose();
      expect(sim.setPose(`0${"_0".repeat(18)}`)).toBe(false);
      expect(sim.getPose()).toBe(pose);
    });
});
