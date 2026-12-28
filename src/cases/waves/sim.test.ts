import { describe, expect, it } from "vitest";
import type { InputFrame } from "../../shell/input";
import { dot3 } from "../../shell/motion";
import { timeAtTurns } from "../../waves/merger";
import { PARAMS_LENGTH } from "../../waves/params";
import { unitLength, unitSeconds } from "../../waves/units";
import { largestShift, polar } from "../../waves/wave";
import { pastOf, telescopeAxes, writeUniforms } from "./scene";
import { CLOSEST, WaveSim } from "./sim";

const input = (over: Partial<InputFrame> = {}): InputFrame => ({
  move: [0, 0, 0],
  look: [0, 0, 0],
  boost: false,
  actions: new Set(),
  pointerLocked: false,
  ...over,
});

/** A world that has run for some seconds with these knobs. */
function run(seconds = 0, knobs: Partial<WaveSim["k"]> = {}, sim = new WaveSim(), keys = input()) {
  const k = { ...sim.k, ...knobs };
  sim.update(0, keys, k);
  for (let t = 0; t < seconds - 1e-9; t += 0.25) sim.update(0.25, keys, k);
  return sim;
}
/** How far the holes are from the middle of the picture (rad). */
const offCentre = (sim: WaveSim) => Math.acos(Math.min(dot3(polar(sim.at).p, sim.axes[2]), 1));

describe("the gravitational wave world", () => {
  it("runs in real time", () => {
    const sim = run();
    const before = sim.time;
    expect(before).toBeCloseTo(timeAtTurns(sim.k.turns), 6);
    run(30, {}, sim);
    // A million suns: 4.925 s to the unit.
    expect((sim.time - before) * 4.925491).toBeCloseTo(30, 3);
    expect(run(10, { timeScale: 0 }).time).toBe(before);
  });

  it("is over sooner for lighter holes, and the stars sway less", () => {
    const [heavy, light] = [run(), run(0, { mass: 100 })];
    const total = (s: WaveSim) => -s.time * unitSeconds(s.suns);
    expect(total(heavy) / total(light)).toBeCloseTo(10, 6);
    const sway = (s: WaveSim) => largestShift(s.strainAt(0));
    expect(sway(heavy) / sway(light)).toBeCloseTo(10, 6);
  });

  it("looks at the holes from where the sliders say", () => {
    for (const tilt of [0, 30, 60, 90]) {
      const sim = run(0, { tilt, distance: 2 });
      expect(Math.hypot(...sim.at)).toBeCloseTo(2, 9);
      expect(offCentre(sim)).toBeLessThan(1e-6);
      expect((Math.acos(sim.at[2] / 2) * 180) / Math.PI).toBeCloseTo(tilt, 1);
    }
  });

  it("keeps the view when a slider moves you", () => {
    const sim = run();
    run(1, {}, sim, input({ look: [0.02, 0.03, 0] }));
    const seen = offCentre(sim);
    expect(seen).toBeGreaterThan(0.05);
    for (const tilt of [20, 0, 45, 90]) {
      run(0, { tilt }, sim);
      expect(offCentre(sim)).toBeCloseTo(seen, 6);
      expect((Math.acos(sim.at[2] / 0.5) * 180) / Math.PI).toBeCloseTo(tilt, 1);
    }
    run(0, { distance: 3 }, sim);
    expect(Math.hypot(...sim.at)).toBeCloseTo(3, 9);
    expect(offCentre(sim)).toBeCloseTo(seen, 6);
  });

  it("lets nobody get where there is no wave yet", () => {
    const sim = run(0, { speed: 1 });
    for (let i = 0; i < 40; i++) {
      run(0.25, {}, sim, input({ move: [0, 0, 1] }));
      expect(Math.hypot(...sim.eye)).toBeGreaterThan(CLOSEST - 1e-6);
    }
    expect(sim.events().join()).toContain("as close as you can go");
    // Heavier holes push you out.
    const far = run(0, { mass: 100, distance: 0.3 });
    run(0, { mass: 1000 }, far);
    expect(Math.hypot(...far.at)).toBeCloseTo(0.3, 9);
    expect(0.3 / unitLength(1e6)).toBeGreaterThan(CLOSEST);
  });

  it("tells when the holes merge and when the wave has passed", () => {
    const sim = run(0, { timeScale: 60 });
    run(1.5, {}, sim);
    expect(sim.achieved()).toEqual([]);
    run(10, {}, sim);
    expect(sim.achieved()).toEqual(["merged", "quiet"]);
    expect(sim.events().join()).toContain("memory");
    expect(sim.progress()).toBe(1);
    sim.onButton("again");
    expect(sim.time).toBeCloseTo(timeAtTurns(sim.k.turns), 6);
  });

  it("starts again when the number of orbits changes", () => {
    const sim = run(20);
    run(0, { turns: 2 }, sim);
    expect(sim.time).toBeCloseTo(timeAtTurns(2), 6);
  });

  it("comes back from a link", () => {
    const sim = run(10, { tilt: 35 });
    const other = run(0, { tilt: 35 });
    expect(other.setPose(sim.getPose())).toBe(true);
    expect(other.getPose()).toBe(sim.getPose());
    for (const bad of ["", "1_2", "0_0_0_0_0_1_1_0_0_0", "1_0_0_0_0_0_1_0_0_0"])
      expect(other.setPose(bad)).toBe(false);
  });

  it("has no wave when it is switched off", () => {
    expect(run(0, { wave: false }).strainAt(0)).toEqual([0, 0]);
  });
});

describe("the telescope", () => {
  it("points a quarter turn away from the holes", () => {
    const sim = run();
    const [, , back] = telescopeAxes(sim.at);
    expect(dot3(back, polar(sim.at).p)).toBeCloseTo(0, 9);
    // Above the holes, as you hover there.
    expect(dot3(back, sim.axes[1])).toBeLessThan(-0.99);
  });

  it("knows where the stars have been, but not before the run", () => {
    const sim = run();
    expect(pastOf(sim)).toHaveLength(64);
    sim.setPose(sim.getPose().replace(/_[^_]*$/, "_-640"));
    expect(pastOf(sim)).toHaveLength(0);
  });

  it("gives the shader only numbers", () => {
    for (const tilt of [0, 60, 90]) {
      const d = new Float32Array(PARAMS_LENGTH);
      writeUniforms(d, run(5, { tilt }), 800, 500);
      expect(d.every(Number.isFinite)).toBe(true);
    }
  });
});
