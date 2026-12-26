import { describe, expect, it } from "vitest";
import { hamiltonian, lower, metric, radius, staticVelocity } from "../../bh/kerr";
import type { Gpu, KnobValues } from "../../shell/case";
import type { InputFrame } from "../../shell/input";
import { BlackHoleCase } from "./bh-case";

function falling(knobs: KnobValues = {}): { c: BlackHoleCase; k: KnobValues } {
  const c = new BlackHoleCase();
  // Only the disc table is written outside render().
  const gpu = { device: { queue: { writeBuffer: () => {} } } } as unknown as Gpu;
  (c as unknown as { gpu: Gpu }).gpu = gpu;
  const k: KnobValues = {};
  for (const d of c.knobs) if ("default" in d) k[d.key] = d.default as never;
  return { c, k: { ...k, motion: "fall", ...knobs } };
}

const input = (move: [number, number, number]): InputFrame =>
  ({ move, look: [0, 0, 0], boost: true, actions: new Set() }) as unknown as InputFrame;

const norm = (c: BlackHoleCase, a: number) =>
  hamiltonian(a, c.getPose().split("_").map(Number).slice(0, 8));

describe("black hole: the ship's 4-velocity", () => {
  it("stays a unit vector under hard thrust", () => {
    for (const spin of [0, 0.9]) {
      const { c, k } = falling({ spin, speed: 10, timeScale: 10 });
      for (let i = 0; i < 30; i++) c.update(1 / 60, input([1, 0, i % 2]), k);
      expect(norm(c, spin)).toBeCloseTo(-0.5, 2);
    }
  });

  it("is repaired in a link that carries a drifted one", () => {
    const { c, k } = falling();
    c.update(0, input([0, 0, 0]), k);
    const pose =
      "45.2682_-0.723221_0_0.101642_-3.13423_2.95633_0_-0.415486_0_-1_0_0.139173_0_0.990268_-0.990268_0_0.139173_1";
    expect(hamiltonian(0, pose.split("_").map(Number).slice(0, 8))).toBeCloseTo(-0.4858, 3);
    expect(c.setPose(pose)).toBe(true);
    expect(norm(c, 0)).toBeCloseTo(-0.5, 3);
  });
});

describe("black hole: the orbit button", () => {
  const radiusOf = (c: BlackHoleCase, a: number): number => {
    const [, x, y, z] = c.getPose().split("_").map(Number);
    return radius(a, x, y, z);
  };

  it("holds the distance from a spinning hole, from the start view", () => {
    for (const spin of [0, 0.6, 0.9]) {
      const { c, k } = falling({ spin, timeScale: 10 });
      c.update(0, input([0, 0, 0]), k);
      const r0 = radiusOf(c, spin);
      c.onButton("orbit");
      expect(c.achieved()).toContain("orbit");
      let min = r0;
      let max = r0;
      // 100 s at ten times speed: 1000 M, several turns even at the start distance.
      for (let i = 0; i < 6000; i++) {
        c.update(1 / 60, input([0, 0, 0]), k);
        const r = radiusOf(c, spin);
        min = Math.min(min, r);
        max = Math.max(max, r);
      }
      expect(max - min).toBeLessThan(0.01 * r0);
    }
  });

  it("says so where no orbit exists, and leaves the ship alone", () => {
    const { c, k } = falling({ spin: 0 });
    c.update(0, input([0, 0, 0]), k);
    // Hovering at r = 2.5 M, inside the light orbit at 3 M.
    const p = lower(metric(0, 2.5, 0, 0), staticVelocity(0, 2.5, 0, 0));
    const pose = [0, 2.5, 0, 0, ...p, 0, 1, 0, 0, 0, 1, 1, 0, 0, 0].join("_");
    expect(c.setPose(pose)).toBe(true);
    c.achieved();
    const before = c.getPose();
    c.onButton("orbit");
    expect(c.achieved()).not.toContain("orbit");
    expect(c.getPose()).toBe(before);
  });
});

describe("black hole: a pose from a link", () => {
  it("is refused when its axes are no axes, and the ship stays where it was", () => {
    const { c, k } = falling();
    c.update(0, input([0, 0, 0]), k);
    const before = c.getPose();
    const xs = before.split("_");
    const zeroAxes = [...xs.slice(0, 8), ...new Array<string>(9).fill("0"), xs[17]].join("_");
    expect(c.setPose(zeroAxes)).toBe(false);
    expect(c.getPose()).toBe(before);
    expect(c.setPose(before)).toBe(true);
  });
});
