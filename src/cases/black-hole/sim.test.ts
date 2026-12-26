import { describe, expect, it } from "vitest";
import { hamiltonian, lower, metric, radius, staticVelocity } from "../../bh/kerr";
import type { Case, KnobValues, Posable } from "../../shell/case";
import { IDLE_INPUT } from "../../shell/case-host";
import type { InputFrame } from "../../shell/input";
import { defaultsOf } from "../../shell/knobs";
import { blackHoleCase } from "./bh-case";
import { BH_KNOBS, type BhKnobs } from "./knobs";
import { BhSim } from "./sim";

/** A simulation, and knobs with which its ship falls freely. */
const falling = (some: Partial<BhKnobs> = {}): { c: BhSim; k: BhKnobs } => ({
  c: new BhSim(),
  k: { ...defaultsOf(BH_KNOBS), motion: "fall", ...some },
});

const input = (move: [number, number, number]): InputFrame =>
  ({ move, look: [0, 0, 0], boost: true, actions: new Set() }) as unknown as InputFrame;

const at = (c: BhSim): [number, number, number] => [c.state[1], c.state[2], c.state[3]];

const norm = (c: BhSim, a: number) =>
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
  const radiusOf = (c: BhSim, a: number): number => {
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

describe("black hole: hovering", () => {
  const hover = (some: Partial<BhKnobs> = {}): { c: BhSim; k: BhKnobs } =>
    falling({ motion: "hover", ...some });

  it("holds the ship in place, and the keys shift it", () => {
    const { c, k } = hover();
    for (let i = 0; i < 60; i++) c.update(1 / 60, input([0, 0, 0]), k);
    expect(radius(0, ...at(c))).toBeCloseTo(30, 6);
    // Forward for 2 s at 0.5 M per second, four times that with Shift.
    for (let i = 0; i < 120; i++) c.update(1 / 60, input([0, 0, 1]), k);
    expect(radius(0, ...at(c))).toBeCloseTo(26, 6);
  });

  it("ends where no rocket can hold the ship, and the fall goes through the horizon", () => {
    const { c, k } = hover({ speed: 10 });
    c.update(0, input([0, 0, 0]), k);
    for (let i = 0; i < 1200 && !c.falling; i++) c.update(1 / 60, input([0, 0, 1]), k);
    expect(c.falling).toBe(true);
    expect(radius(0, ...at(c))).toBeGreaterThan(2);
    expect(c.events()[0]).toMatch(/No rocket can hover/);
    for (let i = 0; i < 600 && radius(0, ...at(c)) > 2; i++) c.update(1 / 60, input([0, 0, 0]), k);
    expect(c.achieved()).toContain("horizon");
    expect(c.status()).toMatch(/inside the horizon/);
  });

  it("ends when the Ship knob changes, and starts again when it changes back", () => {
    const { c, k } = hover();
    c.update(0, input([0, 0, 0]), k);
    c.onButton("orbit");
    expect(c.falling).toBe(true);
    c.update(0, input([0, 0, 0]), { ...k, motion: "fall" });
    c.update(0, input([0, 0, 0]), k);
    expect(c.falling).toBe(false);
  });
});

describe("black hole: a star", () => {
  it("sends a ship that hits its surface back to the start", () => {
    const { c, k } = falling({ body: "star", timeScale: 40, starRadius: 6 });
    for (let i = 0; i < 600; i++) {
      c.update(1 / 60, input([0, 0, 0]), k);
      expect(radius(0, ...at(c))).toBeGreaterThan(6);
      if (c.events().length > 0) return expect(radius(0, ...at(c))).toBeCloseTo(30, 6);
    }
    expect.unreachable("the ship never came down");
  });
});

describe("black hole: a knob that the panel changes", () => {
  it("sends the ship to the start for another spin, and ends an orbit for another motion", () => {
    const world = blackHoleCase();
    // One object, changed in place, as the shell does it.
    const values = { ...defaultsOf(BH_KNOBS) } as KnobValues;
    const pose = (): string => (world as Case & Posable).getPose();
    const placeIn = (p: string): string[] => p.split("_").slice(1, 4);
    world.update(0, IDLE_INPUT, values);
    const start = pose();
    world.update(1, { ...IDLE_INPUT, move: [0, 0, 1] }, values);
    expect(pose()).not.toBe(start);
    values.spin = 0.5;
    world.update(0, IDLE_INPUT, values);
    expect(placeIn(pose())).toEqual(placeIn(start));
    world.onButton!("orbit");
    expect(world.status!()).toMatch(/free fall/);
    values.motion = "fall";
    world.update(0, IDLE_INPUT, values);
    values.motion = "hover";
    world.update(0, IDLE_INPUT, values);
    expect(world.status!()).toMatch(/hovering/);
  });
});
