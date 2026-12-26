import { describe, expect, it } from "vitest";
import { column, multiply } from "../../math/mat4";
import { Cover } from "../../quotient/cover";
import { SPACES, outside } from "../../quotient/quotients";
import { IDLE_INPUT } from "../../shell/case-host";
import type { InputFrame } from "../../shell/input";
import { findInSight } from "./in-sight";
import type { ClosedKnobs } from "./knobs";
import { ClosedSim } from "./sim";

const FORWARD: InputFrame = { ...IDLE_INPUT, move: [0, 0, 1], boost: true };
const inSpace = (more: Partial<ClosedKnobs>) => {
  const sim = new ClosedSim();
  const k = { ...sim.k, ...more };
  sim.update(0, IDLE_INPUT, k);
  return { sim, k };
};

/** How far the camera is from being a frame of its space: the largest entry of c⁻¹c − 1. */
function distortion(sim: ClosedSim): number {
  const one = multiply(sim.cell.quotient.space.inverse(sim.camera), sim.camera);
  return Math.max(...Array.from(one, (x, i) => Math.abs(x - (i % 5 === 0 ? 1 : 0))));
}

describe("flying in a closed universe", () => {
  for (const space of Object.values(SPACES))
    it(`${space}: never leaves the cell, and counts the walls`, () => {
      const { sim, k } = inSpace({ space, speed: 4 });
      const input: InputFrame = { ...FORWARD, move: [0.4, 0.3, 1], look: [0.003, 0.002, 0] };
      const seen: string[] = [];
      for (let i = 0; i < 240; i++) {
        sim.update(1 / 60, input, k);
        expect(outside(sim.cell.quotient, column(sim.camera, 3))).toBeLessThan(0);
        seen.push(...sim.achieved());
      }
      expect(distortion(sim)).toBeLessThan(1e-9);
      const walls = parseInt(sim.status());
      expect(walls).toBeGreaterThan(0);
      expect(seen).toEqual(walls >= 5 ? ["wall", "five"] : ["wall"]);
      expect(sim.events()).toHaveLength(1);
    });

  // The old camera is no frame of the new space: the picture could stay black.
  it("starts afresh in another space, and only then", () => {
    const { sim, k } = inSpace({ space: "right-angled", speed: 6 });
    for (let i = 0; i < 90; i++) sim.update(1 / 30, FORWARD, k);
    const { cell } = sim;
    sim.update(0, IDLE_INPUT, { ...k, fog: 0.1, thickness: 0.2 });
    expect(sim.cell).toBe(cell);
    sim.update(0, IDLE_INPUT, { ...k, RH: 5 });
    expect(sim.cell).not.toBe(cell);
    expect(sim.status()).not.toBe("0 walls crossed");
    for (const space of Object.values(SPACES)) {
      if (space === k.space) continue;
      sim.update(0, IDLE_INPUT, { ...k, space });
      expect(sim.getPose()).toBe(inSpace({ space }).sim.getPose());
      expect(sim.status()).toBe("0 walls crossed");
    }
  });

  it("comes back from a link in the same space", () => {
    for (const space of ["poincare", "mirror-flip", "seifert-weber"] as const) {
      const { sim, k } = inSpace({ space });
      sim.update(0.2, { ...FORWARD, look: [0.3, 0.1, 0] }, k);
      const other = inSpace({ space }).sim;
      expect(other.setPose(sim.getPose())).toBe(true);
      sim.camera.forEach((x, i) => expect(other.camera[i]).toBeCloseTo(x, 4));
      expect(other.setPose(new Array(16).fill(0).join("_"))).toBe(false);
    }
  });
});

describe("what is in sight", () => {
  const look = (more: Partial<ClosedKnobs>) => {
    const { sim } = inSpace(more);
    const { quotient, inradius } = sim.cell;
    return findInSight(sim, new Cover(quotient), inradius, sim.camera, 16 / 9);
  };

  it("holds every copy in a finite group, you among them", () => {
    const { near, far, you } = look({ space: "poincare" });
    expect(near.length + far.length).toBe(120);
    expect(you).toHaveLength(120);
    expect(you.every((y) => y.brightness === 1)).toBe(true);
  });

  it("ends at the view distance in an endless cover", () => {
    const count = (reach: number) => {
      const { near, far, you } = look({ space: "three-torus", reach });
      for (const { frame } of you)
        expect(Math.hypot(frame[12], frame[13], frame[14])).toBeLessThan(4 * reach + 2);
      return near.length + far.length;
    };
    expect(count(5)).toBeGreaterThan(2 * count(2));
  });

  it("leaves out what the knobs switch off", () => {
    const { near, far, you } = look({ space: "lens", lattice: false, self: false });
    expect([...near, ...far, ...you]).toEqual([]);
  });
});
