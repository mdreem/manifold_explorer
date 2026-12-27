import { describe, expect, it } from "vitest";
import { column } from "../../math/mat4";
import { IDLE_INPUT } from "../../shell/case-host";
import type { InputFrame } from "../../shell/input";
import { CurvatureSim, LEASH } from "./sim";

const FORWARD: InputFrame = { ...IDLE_INPUT, move: [0, 0, 1], boost: true };

/** The viewer's distance (m) from the centre in every pane. */
const metresOut = (sim: CurvatureSim): number[] =>
  sim.spaces.map((s) => s.space.distanceFromOrigin(column(sim.frameIn(s), 3)) * s.unit);

describe("flying in a space of any curvature", () => {
  it("shows the same place in all three panes", () => {
    const sim = new CurvatureSim();
    const k = { ...sim.k, layout: "compare" } as const;
    const input: InputFrame = { ...FORWARD, move: [0.3, 0.2, 1], look: [0.02, 0.01, 0] };
    for (let i = 0; i < 30; i++) sim.update(1 / 30, input, k);
    expect(sim.spaces.map((s) => s.space.curvature)).toEqual([-1, 0, 1]);
    const [h, e, s] = metresOut(sim);
    expect(h).toBeCloseTo(e, 6);
    expect(s).toBeCloseTo(e, 6);
  });

  it("keeps the viewer where they are while the dial turns", () => {
    const sim = new CurvatureSim();
    const { k } = sim;
    const [start] = metresOut(sim);
    for (const kappa of [0.2, 0, -0.5, -1, 1]) {
      sim.update(0, IDLE_INPUT, { ...k, kappa });
      expect(metresOut(sim)[0]).toBeCloseTo(start, 6);
    }
  });

  it("stops the viewer at the leash", () => {
    const sim = new CurvatureSim();
    const k = { ...sim.k, speed: 6, kappa: -0.5 };
    for (let i = 0; i < 300; i++) sim.update(1 / 30, { ...FORWARD, move: [0, 0, -1] }, k);
    expect(metresOut(sim)[0]).toBeCloseTo(LEASH, 6);
    expect(sim.speed().value).toBe("0.0 m/s");
    expect(sim.status()).toMatch(/at the edge/);
    expect(sim.events()).toHaveLength(1);
    // Back inside, the edge is forgotten.
    for (let i = 0; i < 9; i++) sim.update(1 / 30, FORWARD, k);
    expect(metresOut(sim)[0]).toBeLessThan(LEASH - 1);
    expect(sim.status()).not.toMatch(/at the edge/);
  });

  it.each([
    ["in H³", { kappa: -0.8 }],
    ["in flat space", { kappa: 0 }],
    ["side by side", { layout: "compare" }],
  ] as const)("slides along the leash %s", (_name, knobs) => {
    const sim = new CurvatureSim();
    const k = { ...sim.k, ...knobs, speed: 3 };
    // Straight back to the leash, then backwards and to the right at once.
    for (let i = 0; i < 200; i++) sim.update(1 / 30, { ...FORWARD, move: [0, 0, -1] }, k);
    const before = sim.getPose();
    for (let i = 0; i < 15; i++) sim.update(1 / 30, { ...FORWARD, move: [1, 0, -1] }, k);
    expect(metresOut(sim)[0]).toBeCloseTo(LEASH, 6);
    expect(parseFloat(sim.speed().value)).toBeGreaterThan(3);
    const place = (pose: string): number[] => pose.split("_").slice(0, 3).map(Number);
    const [a, b] = [place(before), place(sim.getPose())];
    expect(Math.hypot(...a.map((x, i) => x - b[i]))).toBeGreaterThan(1);
  });

  it("goes on from the link where forward used to do nothing", () => {
    const sim = new CurvatureSim();
    const stuck =
      "-3.39029_-1.44168_-8.21142_0.982944_0.0941536_-0.157974_-0.14881_0.911934_-0.382404_0.108057_0.399389_0.910391";
    expect(sim.setPose(stuck)).toBe(true);
    for (let i = 0; i < 30; i++) sim.update(1 / 30, { ...FORWARD, boost: false }, sim.k);
    expect(metresOut(sim)[0]).toBeGreaterThan(LEASH + 1);
    expect(sim.events()).toEqual([]);
  });

  it("comes back to the start after one lap of S³", () => {
    const sim = new CurvatureSim();
    const k = { ...sim.k, kappa: 1, speed: 6 };
    sim.update(0, IDLE_INPUT, k);
    const start = Array.from(sim.frameIn(sim.spaces[0]));
    const off = (): number =>
      Math.max(...sim.frameIn(sim.spaces[0]).map((x, i) => Math.abs(x - start[i])));
    let [farthest, nearest] = [0, Infinity];
    // One lap is 8π m, at up to 24 m/s.
    for (let i = 0; i < 1300; i++) {
      sim.update(1 / 1000, FORWARD, k);
      farthest = Math.max(farthest, metresOut(sim)[0]);
      if (i > 600) nearest = Math.min(nearest, off());
    }
    expect(farthest).toBeGreaterThan(11);
    expect(nearest).toBeLessThan(0.01);
  });

  it("brings the viewer back to the leash when S³ is turned into an endless space", () => {
    for (const kappa of [0, -1]) {
      const sim = new CurvatureSim();
      // Nearly flat: the antipode is 126 m away.
      const k = { ...sim.k, kappa: 0.01, speed: 6 };
      for (let i = 0; i < 150; i++) sim.update(1 / 30, FORWARD, k);
      const far = metresOut(sim)[0];
      expect(far).toBeGreaterThan(100);
      sim.update(1 / 30, IDLE_INPUT, { ...k, kappa });
      expect(sim.distance).toBeGreaterThan(0.8 * far);
      for (let i = 0; i < 60; i++) sim.update(1 / 30, IDLE_INPUT, { ...k, kappa });
      expect(metresOut(sim)[0]).toBeCloseTo(LEASH, 6);
      expect(new CurvatureSim().setPose(sim.getPose())).toBe(true);
    }
  });

  it("notices the dial's sweep from end to end, and the view side by side", () => {
    const sim = new CurvatureSim();
    const { k } = sim;
    for (const kappa of [0.5, 0.95, 0]) sim.update(0, IDLE_INPUT, { ...k, kappa });
    expect(sim.achieved()).toEqual([]);
    sim.update(0, IDLE_INPUT, { ...k, kappa: -1 });
    expect(sim.achieved()).toEqual(["sweep"]);
    for (let i = 0; i < 3; i++) sim.update(0, IDLE_INPUT, { ...k, layout: "compare" });
    expect(sim.achieved()).toEqual(["compare"]);
  });

  it("comes back from a link, and refuses one that is no pose", () => {
    const sim = new CurvatureSim();
    sim.update(0.2, { ...FORWARD, look: [0.4, -0.2, 0.1] }, sim.k);
    const other = new CurvatureSim();
    expect(other.setPose(sim.getPose())).toBe(true);
    expect(metresOut(other)[0]).toBeCloseTo(metresOut(sim)[0], 4);
    // Beyond the leash, in S³ (the dial's start).
    const beyond = [12, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1].join("_");
    expect(new CurvatureSim().setPose(beyond)).toBe(true);
    const pose = other.getPose();
    expect(other.setPose(new Array(12).fill(0).join("_"))).toBe(false);
    expect(other.setPose([50, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1].join("_"))).toBe(false);
    expect(other.getPose()).toBe(pose);
  });
});
