import { describe, expect, it } from "vitest";
import { IDLE_INPUT } from "../../shell/case-host";
import type { InputFrame } from "../../shell/input";
import { defaultsOf } from "../../shell/knobs";
import { EYE } from "../../city/walk";
import { CITY_KNOBS, type CityKnobs } from "./knobs";
import { CitySim } from "./sim";

const knobs = (some: Partial<CityKnobs> = {}): CityKnobs => ({
  ...defaultsOf(CITY_KNOBS),
  ...some,
});
const FORWARD: InputFrame = { ...IDLE_INPUT, move: [0, 0, 1] };
const TOGGLE: InputFrame = { ...IDLE_INPUT, actions: new Set(["toggleFly"]) };

function run(sim: CitySim, seconds: number, input: InputFrame, k = knobs(), fps = 60): void {
  for (let i = 0; i < seconds * fps; i++) sim.update(1 / fps, input, k);
}
const speedOf = (sim: CitySim): number => Math.hypot(...sim.ownVelocity());

describe("city simulation", () => {
  it("walks north at the chosen share of c", () => {
    const sim = new CitySim();
    const [x, , z] = sim.eye;
    run(sim, 2, FORWARD);
    expect(speedOf(sim)).toBeCloseTo(0.35, 3);
    expect(sim.eye[2]).toBeLessThan(z - 10);
    expect(sim.eye[0]).toBeCloseTo(x, 6);
    expect(sim.eye[1]).toBeCloseTo(EYE, 6);
  });

  it("comes to the same place at any frame rate", () => {
    const [slow, fast] = [30, 144].map((fps) => {
      const sim = new CitySim();
      run(sim, 1, FORWARD, knobs(), fps);
      return sim.eye[2];
    });
    expect(Math.abs(slow - fast)).toBeLessThan(0.1);
  });

  it("doubles the rapidity with Shift, and stays below c", () => {
    const sim = new CitySim();
    run(sim, 3, { ...FORWARD, boost: true }, knobs({ speed: 0.95 }));
    expect(Math.atanh(speedOf(sim))).toBeCloseTo(2 * Math.atanh(0.95), 3);
    expect(speedOf(sim)).toBeLessThan(1);
  });

  it("is no faster with two keys than with one", () => {
    const sim = new CitySim();
    run(sim, 3, { ...IDLE_INPUT, move: [1, 0, 1] }, knobs({ speed: 0.6 }));
    expect(speedOf(sim)).toBeCloseTo(0.6, 3);
  });

  it("adds the boost to your own speed by the relativistic sum", () => {
    const sim = new CitySim();
    run(sim, 3, FORWARD, knobs({ beta: 0.8, speed: 0.5, boostDir: "north" }));
    expect(Math.hypot(...sim.observer().velocity)).toBeCloseTo((0.8 + 0.5) / (1 + 0.8 * 0.5), 3);
    expect(sim.achieved()).toContain("fast");
    expect(sim.achieved()).toEqual([]);
  });

  it("runs the city's clock faster by γ while you move", () => {
    const [still, moving] = [IDLE_INPUT, FORWARD].map((input) => {
      const sim = new CitySim();
      const k = knobs({ speed: 0.6 });
      run(sim, 3, input, k);
      const before = sim.driven;
      run(sim, 1, input, k);
      return sim.driven - before;
    });
    expect(moving / still).toBeCloseTo(1.25, 3);
  });

  it("takes off, rises, lands and sinks back to eye height", () => {
    const sim = new CitySim();
    sim.update(1 / 60, TOGGLE, knobs());
    expect(sim.controls().mode).toBe("fly");
    expect(sim.achieved()).toEqual(["flew"]);
    run(sim, 1, { ...IDLE_INPUT, move: [0, 1, 0] });
    expect(sim.eye[1]).toBeGreaterThan(5);
    sim.update(1 / 60, TOGGLE, knobs());
    expect(sim.controls().mode).toBe("walk");
    run(sim, 5, IDLE_INPUT);
    expect(sim.eye[1]).toBeCloseTo(EYE, 2);
  });

  it("changes nothing on a frame without time", () => {
    const sim = new CitySim();
    run(sim, 1, FORWARD);
    const before = sim.getPose();
    sim.update(0, FORWARD, knobs());
    expect(sim.getPose()).toBe(before);
  });

  it("takes you on the twins' trip and back, younger than the twin at home", () => {
    const sim = new CitySim();
    const k = knobs({ twins: "travel", c: 10, timeScale: 1 });
    run(sim, 0.5, FORWARD, k);
    const [x, , z] = sim.eye;
    expect(speedOf(sim)).toBe(0);
    run(sim, 3, FORWARD, k);
    expect(sim.ownVelocity()[2]).toBeCloseTo(-0.6, 6);
    run(sim, 10, FORWARD, k);
    expect(sim.achieved()).toEqual(["turned", "reunited"]);
    expect([sim.eye[0], sim.eye[2]]).toEqual([x, z]);
    const { own, seen, reckoned } = sim.twins!.readings();
    expect(own).toBeCloseTo(8.17, 1);
    expect([seen, reckoned]).toEqual([10, 10]);
    // Off again: you walk by yourself.
    run(sim, 1, FORWARD, knobs());
    expect(sim.twins).toBeUndefined();
    expect(speedOf(sim)).toBeGreaterThan(0.3);
  });

  it("knows when you come home much younger", () => {
    const sim = new CitySim();
    run(sim, 12, IDLE_INPUT, knobs({ twins: "travel", c: 10, timeScale: 1, tripSpeed: 0.95 }));
    expect(sim.achieved()).toEqual(["turned", "reunited", "younger"]);
  });

  it("adds up what each twin saw to what the other one lived through", () => {
    const sim = new CitySim();
    run(sim, 1, IDLE_INPUT, knobs({ twins: "travel", c: 10, timeScale: 1 }));
    const { trip } = sim.twins!;
    const { travel, home } = sim.twins!.sights();
    const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
    for (const [parts, own, other] of [
      [travel, trip.own, trip.home],
      [home, trip.home, trip.own],
    ] as const) {
      expect(sum(parts.map((p) => p.lasts))).toBeCloseTo(own, 9);
      expect(sum(parts.map((p) => p.shows))).toBeCloseTo(other, 9);
      expect(parts[0].shows / parts[0].lasts).toBeCloseTo(0.5, 1);
      expect(parts[1].shows / parts[1].lasts).toBeCloseTo(2, 0);
    }
  });

  it("has a clock at the turn that you can read there, ahead of yours", () => {
    const sim = new CitySim();
    const k = knobs({ twins: "travel", c: 10, timeScale: 0 });
    sim.update(0, IDLE_INPUT, k);
    expect(sim.setPose("32_1.65_53_0.12_0_0_0_5")).toBe(true);
    const twins = sim.twins!;
    const last = twins.streetClocks().at(-1)!;
    expect(last[2]).toBeLessThan(sim.eye[2] - 2);
    expect(twins.cityClock(last) - twins.readings().own).toBeGreaterThan(0.4);
  });

  it("shows the twin at home the turn only when its light gets there", () => {
    const sim = new CitySim();
    const k = knobs({ twins: "home", c: 10, timeScale: 1 });
    run(sim, 1 + 7.9, IDLE_INPUT, k);
    expect(sim.achieved()).toEqual([]);
    run(sim, 0.4, IDLE_INPUT, k);
    expect(sim.achieved()).toEqual(["turned"]);
    // Half pace until then: about 4 seconds of the traveller's.
    expect(sim.twins!.readings().seen).toBeCloseTo(4.1, 0);
    run(sim, 3, IDLE_INPUT, k);
    const { own, seen, reckoned } = sim.twins!.readings();
    expect(own).toBe(10);
    expect(seen).toBeCloseTo(sim.twins!.trip.own, 9);
    expect(reckoned).toBeCloseTo(seen, 9);
  });

  it("tells how far the trip is by the watcher's own clock", () => {
    for (const [seat, way, end] of [
      ["travel", "On the way", "Together again: you 8.1 s, your twin 10.0 s"],
      ["home", "Your twin is on the way", "Together again: you 10.0 s, your twin 8.1 s"],
    ] as const) {
      const sim = new CitySim();
      const k = knobs({ twins: seat, c: 10, timeScale: 1 });
      run(sim, 0.5, IDLE_INPUT, k);
      expect(sim.course()!.at).toBe(0);
      expect(sim.status()).toBe("Together, about to part");
      const [start, turn, home] = sim.course()!.stops;
      expect([start.at, home.at]).toEqual([0, 1]);
      expect(turn.at).toBeCloseTo(0.5, 9);
      run(sim, 3, IDLE_INPUT, k);
      expect(sim.course()!.at).toBeLessThan(turn.at);
      expect(sim.status()).toContain(`${way} out · your clock 2.5 s`);
      run(sim, 3, IDLE_INPUT, k);
      expect(sim.course()!.at).toBeGreaterThan(turn.at);
      expect(sim.status()).toContain(`${way} back`);
      run(sim, 6, IDLE_INPUT, k);
      expect(sim.course()!.at).toBe(1);
      expect(sim.status()).toBe(end);
    }
    const walking = new CitySim();
    run(walking, 1, IDLE_INPUT, knobs());
    expect(walking.course()).toBeUndefined();
  });

  it("starts the trip again on request, and stands still when time does", () => {
    const sim = new CitySim();
    const k = knobs({ twins: "travel", c: 10, timeScale: 1 });
    run(sim, 4, IDLE_INPUT, k);
    const pose = sim.getPose();
    run(sim, 1, IDLE_INPUT, { ...k, timeScale: 0 });
    expect(sim.getPose()).toBe(pose);
    const other = new CitySim();
    other.update(0, IDLE_INPUT, k);
    expect(other.setPose(pose)).toBe(true);
    expect(other.eye[2]).toBeCloseTo(sim.eye[2], 3);
    expect(other.twins!.readings().own).toBeCloseTo(sim.twins!.readings().own, 3);
    sim.onButton("part");
    expect(sim.twins!.readings()).toEqual({ own: 0, seen: 0, reckoned: 0 });
  });

  it("comes back to a pose from a link, and refuses a broken one", () => {
    const sim = new CitySim();
    sim.update(0, TOGGLE, knobs());
    run(sim, 1, { ...FORWARD, move: [0.2, 1, 1], look: [0.01, 0.002, 0] });
    const pose = sim.getPose();
    const other = new CitySim();
    expect(other.setPose(pose)).toBe(true);
    expect(other.getPose()).toBe(pose);
    expect(other.setPose("1_2_3")).toBe(false);
    expect(other.getPose()).toBe(pose);
  });
});
