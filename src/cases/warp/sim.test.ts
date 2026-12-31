import { describe, expect, it } from "vitest";
import { IDLE_INPUT } from "../../shell/case-host";
import type { InputFrame } from "../../shell/input";
import { type Vec3, profile, trace } from "../../warp/geometry";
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

  it("does not wait long for a bubble that comes into sight late", () => {
    const sim = open({ ...outside, away: 50 });
    const x = sim.at[0];
    // It is seen from about here on.
    const first = -50 * Math.sqrt(3);
    expect(x - first).toBeCloseTo(20, 6);
    run(sim, 1);
    sim.onButton("again");
    expect(sim.at[0]).toBeCloseTo(x, 6);
  });
});

describe("alongside", () => {
  /** The angle to the ship's middle in the picture, and the light's shift: from the ray that meets it. */
  const sees = (sim: WarpSim) => {
    const back = sim.axes[2];
    const q = back.map((x) => -x) as Vec3;
    const { path, end } = trace(bubbleOf(sim.k), sim.at, q, { keepPath: true });
    return { miss: Math.min(...path!.map((p) => Math.hypot(...p))), end };
  };

  it.each([0, 0.5, 1, 2, 10])("has the ship straight in front at %s c", (warp) => {
    const sim = open({ seat: "alongside", warp, away: 12 });
    expect(sees(sim).miss).toBeLessThan(0.05);
    const start = sim.at;
    run(sim, 3);
    expect(sim.at).toEqual(start);
    expect(sim.brightness).toBe(1);
  });

  it("keeps it there when the distance, the speed or your own place changes", () => {
    const sim = open({ seat: "alongside", warp: 2 });
    sim.update(1 / 60, IDLE_INPUT, { ...sim.k, away: 30 });
    expect(Math.hypot(sim.at[1], sim.at[2])).toBeCloseTo(30, 6);
    expect(sees(sim).miss).toBeLessThan(0.05);
    sim.update(1 / 60, IDLE_INPUT, { ...sim.k, warp: 0.7 });
    expect(sees(sim).miss).toBeLessThan(0.05);
    run(sim, 2, { ...FORWARD, move: [0, 0, -1] });
    expect(sim.at[1]).toBeLessThan(-32);
    expect(sees(sim).miss).toBeLessThan(0.05);
  });

  it("changes places with outside without losing the moment", () => {
    const sim = open({ seat: "alongside", warp: 2 });
    const { at, axes } = sim;
    sim.update(0, IDLE_INPUT, { ...sim.k, seat: "outside" });
    expect(sim.at).toEqual(at);
    sim.axes.flat().forEach((x, i) => expect(x).toBeCloseTo(axes.flat()[i], 9));
    expect(sim.brightness).toBe(1);
    run(sim, 1);
    expect(sim.at[0]).toBeCloseTo(at[0] - 2, 3);
    const later = sim.at;
    sim.update(0, IDLE_INPUT, { ...sim.k, seat: "alongside" });
    run(sim, 1);
    expect(sim.at).toEqual(later);
  });

  it("goes to the ship when it could not be seen yet", () => {
    const sim = open({ seat: "outside", warp: 2 });
    sim.update(0, IDLE_INPUT, { ...sim.k, seat: "alongside" });
    expect(sees(sim).miss).toBeLessThan(0.05);
  });
});

describe("where it arrives", () => {
  const ahead = { seat: "ahead", warp: 2 } as const;

  it("keeps you in place while the bubble comes, stops and stays", () => {
    const sim = open(ahead);
    const start = sim.place;
    // Far away at first, for the map.
    expect(start[0] - sim.at[0]).toBeCloseTo(-30, 3);
    expect(sim.status()).toBe("it still has 30.0 to go · nothing to see yet · time runs 4× faster");
    // It is there before anything can be seen of it. Time runs at its own pace by then.
    run(sim, 7);
    expect(sim.clock).toBeGreaterThan(0);
    expect(sim.status()).toBe("it is already here · nothing to see yet");
    const before = sim.clock;
    run(sim, 1);
    expect(sim.clock - before).toBeCloseTo(1, 6);
    run(sim, 3);
    expect(sim.status()).toContain("you see it at");
    run(sim, 10);
    sim.place.forEach((x, i) => expect(x).toBeCloseTo(start[i], 3));
    expect(sim.status()).toContain("at rest");
    expect(sim.speed().value).toBe("0.00 c");
    sim.onButton("arrive");
    expect(sim.place[0] - sim.at[0]).toBeCloseTo(-30, 3);
    sim.place.forEach((x, i) => expect(x).toBeCloseTo(start[i], 3));
  });

  it("keeps you in place when the bubble's course changes", () => {
    const sim = open({ ...ahead, brake: 30 });
    sim.onButton("arrive");
    const start = sim.place;
    sim.update(0, IDLE_INPUT, { ...sim.k, warp: 5, brake: 20 });
    sim.place.forEach((x, i) => expect(x).toBeCloseTo(start[i], 6));
  });

  it("starts afresh when you come from another seat, and comes back from a link", () => {
    const sim = open({ seat: "outside", warp: 2 });
    run(sim, 1);
    sim.update(0, IDLE_INPUT, { ...sim.k, ...ahead });
    expect(sim.status()).toContain("nothing to see yet");
    run(sim, 5);
    const other = open(ahead);
    expect(other.setPose(sim.getPose())).toBe(true);
    expect(other.clock).toBeCloseTo(sim.clock, 3);
    other.at.forEach((x, i) => expect(x).toBeCloseTo(sim.at[i], 3));
    expect(other.setPose(open({ seat: "outside" }).getPose())).toBe(false);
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
