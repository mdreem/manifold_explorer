import { describe, expect, it } from "vitest";
import { distance } from "../../godel/geometry";
import { IDLE_INPUT } from "../../shell/case-host";
import type { InputFrame } from "../../shell/input";
import type { GodelKnobs } from "./knobs";
import { earthSeen, edgeOf, facing, travellerSeen } from "./scene";
import { GodelSim } from "./sim";

const FORWARD: InputFrame = { ...IDLE_INPUT, move: [0, 0, 1] };

/** A world with some knobs set, as from a link. */
function open(knobs: Partial<GodelKnobs> = {}): GodelSim {
  const sim = new GodelSim();
  sim.update(0, IDLE_INPUT, { ...sim.k, ...knobs });
  return sim;
}

function run(sim: GodelSim, seconds: number, input = IDLE_INPUT, knobs: Partial<GodelKnobs> = {}) {
  const k = { ...sim.k, ...knobs };
  for (let i = 0; i < 60 * seconds; i++) sim.update(1 / 60, input, k);
}

describe("the traveller", () => {
  it("is there twice before leaving, and says so once per trip", () => {
    const sim = open();
    expect(sim.twice).toBe(false);
    let seconds = 0;
    while (!sim.twice && seconds < 30) {
      run(sim, 0.1);
      seconds += 0.1;
    }
    // They have not left yet.
    expect(sim.time).toBeLessThan(0);
    expect(sim.achieved()).toEqual(["twice"]);
    expect(sim.events()).toHaveLength(1);
    const { before, after } = travellerSeen(sim)!;
    expect(after!.clock - before.clock).toBeGreaterThan(30);
    run(sim, 20);
    // The show has begun again.
    expect(sim.twice).toBe(false);
  });

  it("has a clock that goes on where it stood, however far away you are", () => {
    const sim = open();
    run(sim, 3, FORWARD);
    const { before, after } = travellerSeen(sim)!;
    const start = before.clock + before.to / 3;
    const end = after!.clock + after!.from / 3;
    expect(end - start).toBeCloseTo(sim.trip!.own / 3, 6);
  });

  it("only stands there when space turns too slowly for a loop", () => {
    const sim = open({ rotation: 0 });
    expect(sim.trip).toBeUndefined();
    expect(travellerSeen(sim)!.parts).toEqual([]);
    expect(sim.brightness).toBe(1);
    run(sim, 0.1, IDLE_INPUT, { rotation: 4 });
    expect(sim.trip).toBeDefined();
    expect(sim.achieved()).toEqual(["wound"]);
  });

  it("starts again with the button", () => {
    const sim = open();
    const start = sim.time;
    run(sim, 5);
    expect(sim.time).toBeCloseTo(start + 15, 6);
    sim.onButton("again");
    expect(sim.time).toBe(start);
  });
});

describe("moving about", () => {
  it("covers as many metres as the speed says", () => {
    const sim = open({ speed: 2 });
    run(sim, 5, FORWARD);
    const went = distance(edgeOf(sim.k), [0, 0], [sim.at[0], sim.at[1]]);
    // Getting up to speed takes a moment.
    expect(went).toBeGreaterThan(9);
    expect(went).toBeLessThan(10);
  });

  it("round a square does not lead back, because space is curved", () => {
    const sim = open({ speed: 4 });
    for (let side = 0; side < 4; side++) {
      run(sim, 2, FORWARD);
      sim.update(0, { ...IDLE_INPUT, look: [Math.PI / 2, 0, 0] }, sim.k);
    }
    expect(Math.hypot(sim.at[0], sim.at[1])).toBeGreaterThan(1);
    const [, up, back] = sim.axes;
    expect(up[2]).toBeCloseTo(1, 6);
    expect(Math.hypot(...back)).toBeCloseTo(1, 9);
  });

  it("knows where you face, also straight up", () => {
    const sim = open();
    expect(facing(sim)[1]).toBeCloseTo(1, 9);
    sim.update(0, { ...IDLE_INPUT, look: [0, Math.PI / 2, 0] }, sim.k);
    expect(Math.hypot(...facing(sim))).toBeCloseTo(1, 9);
    expect(facing(sim)[1]).toBeCloseTo(1, 6);
  });
});

it("the Earth goes past the edge of sight, and comes back", () => {
  const sim = open({ timeScale: 4, traveller: false });
  const far = () => Math.hypot(...earthSeen(sim)!.q) / edgeOf(sim.k);
  expect(far()).toBeLessThan(0.5);
  run(sim, 12.5);
  expect(far()).toBeGreaterThan(1.1);
  expect(sim.achieved()).toContain("vanished");
  run(sim, 12.5);
  expect(far()).toBeLessThan(0.5);
});

it("comes back from a link", () => {
  const sim = open();
  run(sim, 3, { ...FORWARD, look: [0.001, 0.002, 0] });
  const other = open();
  expect(other.setPose(sim.getPose())).toBe(true);
  other.update(0, IDLE_INPUT, other.k);
  other.at.forEach((x, i) => expect(x).toBeCloseTo(sim.at[i], 3));
  expect(other.time).toBeCloseTo(sim.time, 3);
  expect(other.setPose(new Array(11).fill(0).join("_"))).toBe(false);
  expect(other.setPose("900_0_0_0_0_1_0_-1_0_0_0")).toBe(false);
});
