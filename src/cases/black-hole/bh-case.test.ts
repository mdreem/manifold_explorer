import { describe, expect, it } from "vitest";
import { hamiltonian } from "../../bh/kerr";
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
