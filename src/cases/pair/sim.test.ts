import { describe, expect, it } from "vitest";
import { IDLE_INPUT } from "../../shell/case-host";
import type { InputFrame } from "../../shell/input";
import { potential } from "../../pair/geometry";
import type { Vec3 } from "../../shell/motion";
import type { PairKnobs } from "./knobs";
import { cameraFrame, rayTowards } from "./scene";
import { PairSim } from "./sim";

const FORWARD: InputFrame = { ...IDLE_INPUT, move: [0, 0, 1], boost: true };

/** A world with some knobs set, as from a link. */
function open(knobs: Partial<PairKnobs> = {}): PairSim {
  const sim = new PairSim();
  sim.update(0, IDLE_INPUT, { ...sim.k, ...knobs });
  return sim;
}

function run(sim: PairSim, seconds: number, input = IDLE_INPUT, knobs: Partial<PairKnobs> = {}) {
  const k = { ...sim.k, ...knobs };
  for (let i = 0; i < 60 * seconds; i++) sim.update(1 / 60, input, k);
}

/** The light from straight ahead, for those at rest where the ship is. */
const ahead = (sim: PairSim) =>
  rayTowards(sim.axes, cameraFrame(sim), sim.axes[2].map((x) => -x) as Vec3);

const far = (sim: PairSim) => Math.hypot(...sim.at);

describe("a hovering ship", () => {
  it("comes to rest so exactly that its picture can be kept", () => {
    const sim = open();
    run(sim, 1, { ...FORWARD, look: [0.01, 0.02, 0] });
    run(sim, 2);
    const [at, axes] = [sim.at, sim.axes];
    run(sim, 1);
    expect(sim.at).toEqual(at);
    expect(sim.axes).toEqual(axes);
  });

  it("stays where it is, and sees the sky bluer the deeper it is", () => {
    const sim = open();
    const { at } = sim;
    run(sim, 1);
    expect(sim.at).toEqual(at);
    const seen = ahead(sim);
    expect(Math.hypot(...seen)).toBeCloseTo(1, 12);
    expect(sim.speed().value).toBe("0.00 c");
    const { u } = potential(sim.pair, at);
    expect(sim.speed().rows).toContainEqual([
      "Your clock against far away",
      `×${(1 / u).toFixed(2)}`,
    ]);
  });

  it("flies into the gap between the holes, and is told so once", () => {
    const sim = open({ speed: 3 });
    run(sim, 2.5, FORWARD);
    expect(sim.achieved()).toEqual(["between"]);
    run(sim, 1);
    expect(sim.achieved()).toEqual([]);
  });

  it("is kept off the horizons, also when a hole moves to where it is", () => {
    const sim = open({ apart: 0, speed: 10 });
    run(sim, 3, FORWARD);
    expect(sim.at.every(Number.isFinite)).toBe(true);
    const other = open({ apart: 8 });
    expect(other.setPose("1_0_0_0_0_0_0_0_1_0_1_0")).toBe(true);
    for (let apart = 8; apart >= 0; apart -= 0.01) {
      other.update(1 / 60, IDLE_INPUT, { ...other.k, apart });
      expect(potential(other.pair, other.at).u).toBeLessThan(41.1);
    }
  });

  it("turns more slowly the further it is zoomed in", () => {
    const turned = (zoom: number) => {
      const sim = open({ zoom });
      const before = sim.axes[2];
      sim.update(1 / 60, { ...IDLE_INPUT, look: [0.1, 0, 0] }, sim.k);
      return Math.hypot(...sim.axes[2].map((x, i) => x - before[i]));
    };
    expect(turned(1) / turned(20)).toBeCloseTo(20, 1);
  });
});

describe("a falling ship", () => {
  it("falls in and starts again", () => {
    const sim = open({ motion: "fall", timeScale: 20 });
    // A little to one side: from the middle it would swing between the holes.
    expect(sim.setPose("4_-3_0_0_0_0_0_0_1_1_0_0")).toBe(true);
    const start = far(sim);
    run(sim, 0.2);
    expect(far(sim)).toBeLessThan(start);
    const reached: string[] = [];
    for (let i = 0; i < 1200 && !reached.includes("horizon"); i++) {
      sim.update(1 / 60, IDLE_INPUT, sim.k);
      reached.push(...sim.achieved());
    }
    expect(reached).toContain("horizon");
    expect(sim.events()).toHaveLength(1);
    expect(sim.at).toEqual([0, -15, 1.5]);
  });

  it("floats if it is charged as the holes are", () => {
    const sim = open({ motion: "fall", charge: 1 });
    expect(sim.setPose("1_-4_2_0_0_0_0_0_1_0_-1_0")).toBe(true);
    run(sim, 6);
    expect(sim.at).toEqual([1, -4, 2]);
    expect(sim.achieved()).toEqual(["float"]);
    // Less charge, and it falls.
    run(sim, 1, IDLE_INPUT, { charge: 0.5 });
    expect(far(sim)).toBeLessThan(Math.hypot(1, 4, 2));
  });

  it("can fire its thrusters, and stops when it hovers again", () => {
    const sim = open({ motion: "fall", charge: 1, speed: 5 });
    run(sim, 1, FORWARD);
    expect(Math.hypot(...sim.w)).toBeGreaterThan(0.5);
    // What is ahead looks bluer: the light has a lower frequency for those at rest.
    const seen = ahead(sim);
    expect(Math.hypot(...seen)).toBeLessThan(0.7);
    run(sim, 0.1, IDLE_INPUT, { motion: "hover" });
    expect(sim.w).toEqual([0, 0, 0]);
  });

  it("goes the same way in long and in short frames", () => {
    const [a, b] = [open, open].map((f) => f({ motion: "fall" }));
    for (let i = 0; i < 40; i++) a.update(0.1, IDLE_INPUT, a.k);
    for (let i = 0; i < 400; i++) b.update(0.01, IDLE_INPUT, b.k);
    a.at.forEach((x, i) => expect(x).toBeCloseTo(b.at[i], 3));
  });
});

it("tells when it is zoomed in", () => {
  const sim = open({ zoom: 25 });
  expect(sim.achieved()).toEqual(["zoomed"]);
  run(sim, 0.1);
  expect(sim.achieved()).toEqual([]);
});

it("comes back from a link", () => {
  const sim = open({ motion: "fall" });
  run(sim, 2, { ...FORWARD, look: [0.001, 0.002, 0] });
  const other = open({ motion: "fall" });
  expect(other.setPose(sim.getPose())).toBe(true);
  for (const key of ["at", "w"] as const)
    other[key].forEach((x, i) => expect(x).toBeCloseTo(sim[key][i], 3));
  expect(other.setPose(new Array(12).fill(0).join("_"))).toBe(false);
});
