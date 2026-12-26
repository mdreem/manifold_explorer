import { describe, expect, it } from "vitest";
import { IDLE_INPUT } from "../../shell/case-host";
import type { InputFrame } from "../../shell/input";
import { defaultsOf } from "../../shell/knobs";
import { WORLD_KNOBS, type WorldKnobs } from "./knobs";
import { WorldSim } from "./sim";

const knobs = (some: Partial<WorldKnobs> = {}): WorldKnobs => ({
  ...defaultsOf(WORLD_KNOBS),
  crowd: 3,
  ...some,
});
const FORWARD: InputFrame = { ...IDLE_INPUT, move: [0, 0, 1] };
const TOGGLE: InputFrame = { ...IDLE_INPUT, actions: new Set(["toggleFly"]) };

describe("S³ world simulation", () => {
  it("changes the ground under your feet and leaves everyone where they are", () => {
    const sim = new WorldSim();
    sim.update(1, FORWARD, knobs());
    const { land } = sim;
    const [you, others] = [sim.walk.pose, sim.walk.crowd.people.map((p) => p.pose.u)];
    sim.update(0, IDLE_INPUT, knobs({ rho: 0.3 }));
    expect(sim.land).not.toBe(land);
    expect(sim.land.rho).toBeCloseTo(0.3 * Math.PI, 12);
    expect(sim.walk.pose.u).toEqual(you.u);
    expect(sim.walk.crowd.people.map((p) => p.pose.u)).toEqual(others);
  });

  it("plants other trees without building anything else anew", () => {
    const sim = new WorldSim();
    const { land, wood } = sim;
    sim.update(0, IDLE_INPUT, knobs({ trees: 80 }));
    expect(sim.land).toBe(land);
    expect(sim.wood.length).toBeGreaterThan(wood.length);
    // The first ones stay where they were.
    expect(sim.wood[0].frame).toEqual(wood[0].frame);
    sim.update(0, IDLE_INPUT, knobs({ trees: 0 }));
    expect(sim.wood).toEqual([]);
  });

  it("reports each time the ground becomes flat or a planet", () => {
    const sim = new WorldSim();
    const reached = (rho: number): string[] => {
      sim.update(0, IDLE_INPUT, knobs({ rho }));
      return sim.achieved();
    };
    expect([0.62, 0.5, 0.3, 0.5, 0.7].map(reached)).toEqual([
      [],
      ["flat"],
      [],
      ["flat"],
      ["planet"],
    ]);
  });

  it("comes back from a link, on foot and in the air", () => {
    const sim = new WorldSim();
    sim.update(1, { ...FORWARD, look: [0.4, 0.1, 0] }, knobs());
    for (const input of [IDLE_INPUT, TOGGLE]) {
      sim.update(0.1, input, knobs());
      const pose = sim.getPose();
      const other = new WorldSim();
      other.update(0, IDLE_INPUT, knobs());
      expect(other.setPose(pose)).toBe(true);
      const [a, b] = [pose, other.getPose()].map((p) => p.split("_").map(Number));
      a.forEach((x, i) => expect(b[i]).toBeCloseTo(x, 4));
    }
    expect(sim.achieved()).toContain("flew");
  });

  it("refuses a link without a direction, and stays where it is", () => {
    const sim = new WorldSim();
    const pose = sim.getPose();
    for (const zeros of [`0${"_0".repeat(8)}`, `1${"_0".repeat(17)}`, "", "nonsense"])
      expect(sim.setPose(zeros)).toBe(false);
    expect(sim.getPose()).toBe(pose);
  });

  it("tells how high you fly", () => {
    const sim = new WorldSim();
    sim.update(1 / 60, TOGGLE, knobs({ R: 60 }));
    for (let i = 0; i < 60; i++)
      sim.update(1 / 60, { ...IDLE_INPUT, move: [0, 1, 0] }, knobs({ R: 60 }));
    expect(Number(/(\d+) m up/.exec(sim.status())![1])).toBeGreaterThan(4);
  });
});
