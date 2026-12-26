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
    const pose = other.getPose();
    expect(other.setPose(new Array(12).fill(0).join("_"))).toBe(false);
    expect(other.setPose([50, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1].join("_"))).toBe(false);
    expect(other.getPose()).toBe(pose);
  });
});
