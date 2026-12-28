import { describe, expect, it } from "vitest";
import { IDLE_INPUT } from "../../shell/case-host";
import type { InputFrame } from "../../shell/input";
import { profile } from "../../warp/geometry";
import type { WarpKnobs } from "./knobs";
import { bubbleOf, cameraFrame, holdRadius, rayTowards } from "./scene";
import { WarpSim } from "./sim";

const FORWARD: InputFrame = { ...IDLE_INPUT, move: [0, 0, 1], boost: true };

/** A world with some knobs set, as from a link. */
function open(knobs: Partial<WarpKnobs> = {}): WarpSim {
  const sim = new WarpSim();
  sim.update(0, IDLE_INPUT, { ...sim.k, ...knobs });
  return sim;
}

function run(sim: WarpSim, seconds: number, input = IDLE_INPUT, knobs: Partial<WarpKnobs> = {}) {
  const k = { ...sim.k, ...knobs };
  for (let i = 0; i < 60 * seconds; i++) sim.update(1 / 60, input, k);
}

describe("on board", () => {
  it("stays in the middle of the bubble while the track goes by", () => {
    const sim = open({ warp: 2 });
    run(sim, 1);
    expect(sim.at).toEqual([0, 0, 0]);
    expect(sim.track).toBeCloseTo(2, 6);
    run(sim, 1, IDLE_INPUT, { timeScale: 0 });
    expect(sim.track).toBeCloseTo(2, 6);
  });

  it("sees light from ahead with 1 + v times its frequency", () => {
    const { axes, k } = open({ warp: 2 });
    const q = rayTowards(axes, cameraFrame({ axes, k, at: [0, 0, 0] }), [1, 0, 0]);
    expect(q).toEqual([1, 0, 0]);
  });

  it("can not go further out than one can keep up with, and says so once", () => {
    const sim = open({ warp: 2, speed: 5 });
    run(sim, 5, FORWARD);
    const b = bubbleOf(sim.k);
    const r = Math.hypot(...sim.at);
    expect(r).toBeCloseTo(holdRadius(b), 6);
    expect(b.v * profile(b, r).rest).toBeCloseTo(0.9, 6);
    expect(sim.events()).toHaveLength(1);
    // A faster bubble leaves less room.
    sim.update(1 / 60, IDLE_INPUT, { ...sim.k, warp: 5 });
    expect(Math.hypot(...sim.at)).toBeLessThan(r);
    expect(sim.events()).toEqual([]);
  });

  it("lets you go anywhere while the bubble is slower than that", () => {
    const sim = open({ warp: 0.5, speed: 5 });
    run(sim, 2, FORWARD);
    expect(sim.at[0]).toBeGreaterThan(10);
    // There you move at v against the stars, and so see them as anyone at that speed does.
    const q = rayTowards(sim.axes, cameraFrame(sim), [1, 0, 0]);
    expect(1 / Math.hypot(...q)).toBeCloseTo(Math.sqrt(1.5 / 0.5), 6);
  });
});

describe("outside", () => {
  const outside = { seat: "outside", warp: 2 } as const;

  it("stands still beside the track while the bubble goes by, and again", () => {
    const sim = open(outside);
    const start = sim.at;
    const place = () => (((sim.at[0] + sim.track) % 12) + 12) % 12;
    const here = place();
    run(sim, 7);
    expect(sim.at[0]).toBeCloseTo(start[0] - 14, 3);
    expect(sim.at[1]).toBe(start[1]);
    expect(place()).toBeCloseTo(here, 3);
    expect(sim.achieved()).toEqual(["passed"]);
    let darkest = 1;
    for (let i = 0; i < 60 * 14; i++) {
      sim.update(1 / 60, IDLE_INPUT, sim.k);
      darkest = Math.min(darkest, sim.brightness);
    }
    // Back at the start, in the dark. The track stays where it was.
    expect(darkest).toBeLessThan(0.05);
    expect(sim.brightness).toBe(1);
    expect(sim.at[0]).toBeGreaterThan(-20);
    expect(place()).toBeCloseTo(here, 3);
  });

  it("carries along whoever is in the way", () => {
    const sim = open(outside);
    expect(sim.setPose("5_0.1_0_0_0_1_1_0_0_0")).toBe(true);
    run(sim, 6);
    expect(sim.achieved()).toEqual(["carried"]);
    expect(sim.events()).toHaveLength(1);
    expect(sim.at[0]).toBeGreaterThan(0);
    expect(sim.at[0]).toBeLessThan(1.5);
    expect(sim.brightness).toBe(1);
  });

  it("starts when the knob is turned, and the button brings the bubble back", () => {
    const sim = open();
    run(sim, 0.1, IDLE_INPUT, { seat: "outside" });
    expect(sim.at[1]).toBeLessThan(-5);
    run(sim, 6);
    expect(sim.at[0]).toBeLessThan(0);
    sim.onButton("again");
    expect(sim.at[0]).toBe(6);
  });
});

it("comes back from a link", () => {
  const sim = open({ seat: "outside", warp: 0.5 });
  run(sim, 3, { ...FORWARD, look: [0.001, 0.002, 0] });
  const other = open({ seat: "outside", warp: 0.5 });
  expect(other.setPose(sim.getPose())).toBe(true);
  other.update(0, IDLE_INPUT, other.k);
  other.at.forEach((x, i) => expect(x).toBeCloseTo(sim.at[i], 3));
  expect(other.track).toBeCloseTo(sim.track, 3);
  expect(other.setPose(new Array(10).fill(0).join("_"))).toBe(false);
});
