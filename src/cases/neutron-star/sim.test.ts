import { describe, expect, it } from "vitest";
import { IDLE_INPUT } from "../../shell/case-host";
import type { InputFrame } from "../../shell/input";
import { dot3 } from "../../shell/motion";
import type { StarKnobs } from "./knobs";
import { SPOTS, cameraFrame, radiusOf } from "./scene";
import { StarSim } from "./sim";

const FORWARD: InputFrame = { ...IDLE_INPUT, move: [0, 0, 1], boost: true };

/** A world with some knobs set, as from a link. */
function open(knobs: Partial<StarKnobs> = {}): StarSim {
  const sim = new StarSim();
  sim.update(0, IDLE_INPUT, { ...sim.k, ...knobs });
  return sim;
}

function run(sim: StarSim, seconds: number, input = IDLE_INPUT, knobs: Partial<StarKnobs> = {}) {
  const k = { ...sim.k, ...knobs };
  for (let i = 0; i < 60 * seconds; i++) sim.update(1 / 60, input, k);
}
const height = (sim: StarSim) => Math.hypot(...sim.at) - sim.k.radius;

describe("the star", () => {
  it("turns in slow motion, and stands still at 0", () => {
    const sim = open({ spin: 500, slowMotion: 100 });
    run(sim, 5);
    // 500 turns per second for 5 × 100 µs.
    expect(sim.turned).toBeCloseTo(2 * Math.PI * 0.25, 6);
    run(sim, 1, IDLE_INPUT, { slowMotion: 0 });
    expect(sim.turned).toBeCloseTo(2 * Math.PI * 0.25, 6);
  });

  it("has hot spots that are not opposite each other, as measured", () => {
    const [a, b] = SPOTS.map(({ colatitude: c, longitude: l }): [number, number, number] => [
      Math.sin(c) * Math.cos(l),
      Math.sin(c) * Math.sin(l),
      Math.cos(c),
    ]);
    // Salmi et al. 2024: off by 36° (+26, −11).
    const off = 180 - (Math.acos(dot3(a, b)) * 180) / Math.PI;
    expect(off).toBeGreaterThan(25);
    expect(off).toBeLessThan(62);
  });

  it("shows most of itself, and half without bending", () => {
    const share = (sim: StarSim) => Number(/([\d.]+) %/.exec(sim.status())![1]);
    expect(share(open())).toBeGreaterThan(80);
    expect(share(open({ bending: false }))).toBeLessThan(50);
    expect(open({ radius: 8, mass: 2.3 }).status()).toContain("all of the star");
  });
});

describe("hovering", () => {
  it("lands on the ground and says so once", () => {
    const sim = open({ speed: 40 });
    run(sim, 4, FORWARD);
    expect(height(sim)).toBeCloseTo(0.025, 3);
    expect(sim.achieved()).toEqual(["land"]);
    expect(sim.events()).toHaveLength(1);
    expect(sim.events()).toEqual([]);
    // The ground takes you along if the star grows.
    sim.update(1 / 60, IDLE_INPUT, { ...sim.k, radius: 15 });
    expect(height(sim)).toBeCloseTo(0.03, 3);
  });

  it("keeps the horizon level on a way along the ground", () => {
    const sim = open({ speed: 10 });
    // On the equator, looking north.
    expect(sim.setPose("12.52_0_0_1_0_0_0_0_-1_0_0_0_0")).toBe(true);
    run(sim, 3, { ...FORWARD, boost: false });
    expect(sim.at[2]).toBeGreaterThan(8);
    const out = sim.at.map((x) => x / Math.hypot(...sim.at)) as [number, number, number];
    expect(Math.abs(dot3(sim.axes[2], out))).toBeLessThan(0.02);
  });

  it("is at rest, so only the view boost moves the camera", () => {
    expect(cameraFrame(open())[0]).toEqual(Float64Array.of(0, 0, 0, 1));
    expect(cameraFrame(open({ beta: 0.6 }))[0][3]).toBeCloseTo(1.25, 12);
  });
});

describe("in orbit", () => {
  it("goes round as fast as Kepler says and keeps its distance and its view of the star", () => {
    const sim = open({ ride: "orbit", slowMotion: 1000 });
    const start = [...sim.at];
    const r = Math.hypot(...start);
    const towards = dot3(sim.axes[2], sim.at) / r;
    // T = 2π √(r³/GM), with GM of 2.07 suns in km³/s².
    const period = 2 * Math.PI * Math.sqrt(r ** 3 / (2.07 * 1.32712e11));
    run(sim, 1);
    expect(Math.hypot(...sim.at)).toBeCloseTo(r, 6);
    expect(dot3(sim.axes[2], sim.at) / r).toBeCloseTo(towards, 6);
    const angle = Math.acos(dot3(sim.at, start as [number, number, number]) / r ** 2);
    expect(angle).toBeCloseTo((2 * Math.PI * 1e-3) / period, 3);
    expect(sim.speed().rows).toContainEqual(["Free orbit", "no push needed"]);
  });

  it("ends where only light could go round", () => {
    const small = { ride: "orbit", radius: 8, mass: 2.3, speed: 40 } as const;
    const sim = open(small);
    expect(sim.way).toBeDefined();
    sim.setPose("9_0_0_0_0_1_1_0_0_0_0_0_0");
    expect(radiusOf(sim.k)).toBeLessThan(3);
    run(sim, 0.2);
    expect(sim.way).toBeUndefined();
    expect(sim.events()).toHaveLength(1);
    expect(sim.speed().value).toBe("0.00 c");
  });
});

it("comes back from a link", () => {
  for (const ride of ["hover", "orbit"] as const) {
    const sim = open({ ride });
    run(sim, 1, { ...FORWARD, look: [0.001, 0.002, 0] });
    const other = open({ ride });
    expect(other.setPose(sim.getPose())).toBe(true);
    other.update(0, IDLE_INPUT, other.k);
    other.at.forEach((x, i) => expect(x).toBeCloseTo(sim.at[i], 3));
    expect(other.turned).toBeCloseTo(sim.turned, 3);
    sim.way?.forEach((x, i) => expect(other.way![i]).toBeCloseTo(x, 3));
    expect(other.setPose(new Array(13).fill(0).join("_"))).toBe(false);
  }
  // Inside the star.
  expect(open().setPose("5_0_0_0_0_1_1_0_0_0_0_0_0")).toBe(false);
});
