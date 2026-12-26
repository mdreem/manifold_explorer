import { describe, expect, it } from "vitest";
import {
  type KnobDef,
  type KnobValues,
  type RenderTarget,
  isMapped,
  isPosable,
  isResettable,
} from "./case";
import { IDLE_INPUT } from "./case-host";
import type { ControlSet } from "./controls";
import { type KnobsOf, defaultsOf } from "./knobs";
import { type Simulation, type View, splitWorld } from "./split-world";

const KNOBS = [
  { kind: "number", key: "size", label: "Size", min: 0, max: 9, default: 3 },
  { kind: "boolean", key: "on", label: "On", default: true },
  { kind: "select", key: "way", label: "Way", options: { Up: "up", Down: "down" }, default: "up" },
  { kind: "color", key: "sky", label: "Sky", default: "#000000" },
  { kind: "button", key: "go", label: "Go" },
] as const satisfies readonly KnobDef[];
type Knobs = KnobsOf<typeof KNOBS>;

describe("values of knobs", () => {
  it("have the types of their definitions", () => {
    const k: Knobs = defaultsOf(KNOBS);
    const size: number = k.size;
    const on: boolean = k.on;
    const way: "up" | "down" = k.way;
    const sky: string = k.sky;
    expect({ size, on, way, sky }).toEqual(k);
    // @ts-expect-error A misspelt knob.
    expect(k.sise).toBeUndefined();
    // @ts-expect-error Not one of the options.
    expect(k.way === "left").toBe(false);
    // @ts-expect-error A button has no value.
    expect(k.go).toBeUndefined();
  });
});

class Sim implements Simulation<Knobs> {
  k = defaultsOf(KNOBS);
  time = 0;
  controls = (): ControlSet => ({ mode: "walk", lines: [] });
  update(dt: number, _: unknown, k: Knobs): void {
    this.k = k;
    this.time += dt;
  }
  achieved = (): string[] => ["done"];
}
class Picture implements View<Sim> {
  readonly drawn: number[] = [];
  init(): void {}
  render(sim: Sim): void {
    this.drawn.push(sim.time * sim.k.size);
  }
  achieved = (): string[] => ["seen"];
  dispose(): void {}
}
const about = { title: "", summary: "", tryThis: [] };
const [encoder, target] = [{} as GPUCommandEncoder, {} as RenderTarget];

describe("a world in two parts", () => {
  it("draws the state of the simulation, but not before there is one", () => {
    const view = new Picture();
    const world = splitWorld({ knobs: KNOBS, about, sim: new Sim(), view });
    world.render(encoder, target);
    world.update(2, IDLE_INPUT, { ...defaultsOf(KNOBS), size: 4 });
    world.render(encoder, target);
    expect(view.drawn).toEqual([8]);
    expect(world.achieved!()).toEqual(["done", "seen"]);
  });

  it("lets the simulation see that a knob has changed, though the shell changes it in place", () => {
    const sim = new Sim();
    const world = splitWorld({ knobs: KNOBS, about, sim, view: new Picture() });
    const values = { ...defaultsOf(KNOBS) } as KnobValues;
    world.update(0, IDLE_INPUT, values);
    const before = sim.k;
    values.size = 5;
    expect(before.size).toBe(3);
    world.update(0, IDLE_INPUT, values);
    expect(sim.k.size).toBe(5);
  });

  it("has only the roles of its parts", () => {
    const plain = splitWorld({ knobs: KNOBS, about, sim: new Sim(), view: new Picture() });
    expect([isResettable, isPosable, isMapped].map((is) => is(plain))).toEqual([
      false,
      false,
      false,
    ]);
    const sim = Object.assign(new Sim(), {
      reset: () => {},
      poseVersion: 2,
      getPose: () => "x",
      setPose: () => true,
    });
    const view = Object.assign(new Picture(), { diagram: () => {} });
    const full = splitWorld({ knobs: KNOBS, about, sim, view });
    expect([isResettable, isPosable, isMapped].map((is) => is(full))).toEqual([true, true, true]);
    expect(full.poseVersion).toBe(2);
  });
});
