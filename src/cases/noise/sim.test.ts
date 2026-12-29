import { describe, expect, it } from "vitest";
import { BALL, levels, potential } from "../../noise/field";
import { IDLE_INPUT } from "../../shell/case-host";
import type { InputFrame } from "../../shell/input";
import type { NoiseKnobs } from "./knobs";
import { noiseOf } from "./scene";
import { NoiseSim } from "./sim";

const FORWARD: InputFrame = { ...IDLE_INPUT, move: [0, 0, 1] };

function open(knobs: Partial<NoiseKnobs> = {}): NoiseSim {
  const sim = new NoiseSim();
  sim.update(0, IDLE_INPUT, { ...sim.k, ...knobs });
  return sim;
}
function run(sim: NoiseSim, seconds: number, input = IDLE_INPUT) {
  for (let i = 0; i < 60 * seconds; i++) sim.update(1 / 60, input, sim.k);
}

describe("a ship at the noise", () => {
  it("comes to rest so exactly that its picture can be kept", () => {
    const sim = open();
    run(sim, 1, { ...FORWARD, look: [0.01, 0.02, 0] });
    run(sim, 2);
    const { at, axes } = sim;
    run(sim, 1);
    expect(sim.at).toEqual(at);
    expect(sim.axes).toEqual(axes);
  });

  it("flies into it, is told so once, and has a clock that depends on the place", () => {
    const sim = open({ speed: 10, behind: "sky" });
    const clock = () => sim.speed().rows.find(([name]) => name.startsWith("Your clock"))![1];
    expect(clock()).toBe("×1.000");
    expect(sim.inside).toBe(false);
    run(sim, 2, FORWARD);
    expect(Math.hypot(...sim.at)).toBeLessThan(BALL);
    expect(sim.achieved()).toEqual(["inside"]);
    run(sim, 0.1);
    expect(sim.achieved()).toEqual([]);
    const { value } = potential(levels(noiseOf(sim.k)), sim.at);
    expect(clock()).toBe(`×${Math.exp(value).toFixed(3)}`);
  });

  it("can not fly into the planet, nor be caught in it when it moves", () => {
    const sim = open({ speed: 20 });
    run(sim, 4, FORWARD);
    const from = () => Math.hypot(sim.at[0], sim.at[1] - sim.k.distance, sim.at[2]);
    expect(from()).toBeCloseTo(3.6, 6);
    for (let distance = 16; distance > 14; distance -= 0.1)
      sim.update(1 / 60, IDLE_INPUT, { ...sim.k, distance });
    expect(from()).toBeGreaterThan(3.59);
  });

  it("says how strong the noise is", () => {
    expect(open({ strength: -6 }).status()).toBe("Flat space");
    expect(open({ strength: -5 }).status()).toContain("1.0·10⁻⁵ c², as in clusters of galaxies");
    expect(open({ strength: -1 }).status()).toContain("1.0·10⁻¹ c²");
  });

  it("notices a look at the wall, and real noise under the zoom", () => {
    const sim = open({ behind: "wall", distance: 24 });
    expect(sim.achieved()).toEqual([]);
    expect(sim.setPose("-9_9_5_0_0_1_-0.5_-0.8_0.3")).toBe(true);
    run(sim, 0.1);
    expect(sim.achieved()).toEqual(["wall"]);
    expect(open({ strength: -5, zoom: 100 }).achieved()).toEqual(["real"]);
  });

  it("comes back from a link", () => {
    const sim = open();
    run(sim, 1, { ...FORWARD, look: [0.001, 0.002, 0] });
    const other = open();
    expect(other.setPose(sim.getPose())).toBe(true);
    other.at.forEach((x, i) => expect(x).toBeCloseTo(sim.at[i], 3));
    expect(other.setPose(new Array(9).fill(0).join("_"))).toBe(false);
  });
});
