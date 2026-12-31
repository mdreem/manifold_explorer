import { CLOCK_KELVIN } from "../../city/clock";
import { describe, expect, it } from "vitest";
import { IDLE_INPUT } from "../../shell/case-host";
import { defaultsOf } from "../../shell/knobs";
import { Cells } from "./cells";
import { exposureOf } from "./exposure";
import { CITY_KNOBS, type CityKnobs } from "./knobs";
import { type Sizes, cameraOf, sceneOf, standingOn } from "./scene";
import { CitySim } from "./sim";

const SIZES: Sizes = {
  thing: (kind) =>
    kind.startsWith("tile") || kind === "markings"
      ? { radius: 45, top: 0.2 }
      : { radius: 3, top: kind.startsWith("building") ? 15 : 3 },
  tree: () => ({ radius: 4, top: 10 }),
};
const cells = new Cells();

function look(some: Partial<CityKnobs> = {}, pose?: string, sizes = SIZES) {
  const sim = new CitySim();
  sim.update(0, IDLE_INPUT, { ...defaultsOf(CITY_KNOBS), ...some });
  if (pose) expect(sim.setPose(pose)).toBe(true);
  const camera = cameraOf(sim, 1.6);
  return { sim, camera, scene: sceneOf(sim, cells, camera, sizes) };
}
const count = (things: ReadonlyMap<string, readonly unknown[]>): number =>
  [...things.values()].reduce((n, l) => n + l.length, 0);

describe("the picture of the city", () => {
  it("has houses, trees, people and signals at the start", () => {
    const { scene } = look();
    expect([...scene.things.keys()].some((k) => k.startsWith("building"))).toBe(true);
    expect(scene.trees.length).toBeGreaterThan(0);
    expect(scene.walkers.length).toBeGreaterThan(0);
    expect(scene.bulbs.length).toBeGreaterThan(0);
  });

  it("shows more of the city to a fast observer", () => {
    // Seen from above, where houses hide little.
    const tiles = (beta: number): number => {
      const { things } = look({ beta }, "15_60_53_0_-0.3_1_9").scene;
      return things.get("tile-houses")!.length;
    };
    expect(tiles(0.9)).toBeGreaterThan(1.5 * tiles(0));
  });

  it("notices when a red light looks green, and only then", () => {
    expect(look().scene.redLooksGreen).toBe(false);
    expect(look({ beta: 0.2 }).scene.redLooksGreen).toBe(true);
    expect(look({ beta: 0.5 }).scene.redLooksGreen).toBe(false);
  });

  it("leaves out what is not made yet", () => {
    const { scene } = look({}, undefined, { thing: () => undefined, tree: () => undefined });
    expect(count(scene.things)).toBe(0);
    expect(scene.trees).toEqual([]);
    expect(scene.cars.length).toBeGreaterThan(0);
  });

  it("casts the shadows of what moves only while shadows are on", () => {
    expect(look({ shadows: true }).scene.casters.people.length).toBeGreaterThan(0);
    expect(look({ shadows: false }).scene.casters.people).toEqual([]);
  });

  it("shows cars as far as the city is drawn, where the haze hides that they come and go", () => {
    for (const reach of [120, 320, 600]) {
      const { camera, scene } = look({ reach, density: 1 });
      const away = scene.cars.map((c) => Math.hypot(...c.seen.map((x, i) => x - camera.eye[i])));
      expect(Math.max(...away)).toBeGreaterThan(0.95 * reach);
      expect(Math.max(...away)).toBeLessThanOrEqual(reach);
    }
  });

  it("shows people as far as the city is drawn, and nobody behind the houses", () => {
    const at = (some: Partial<CityKnobs>, pose?: string): number[] =>
      look({ crowd: 12, ...some }, pose).scene.walkers.map(({ places: [{ frame: f }] }) =>
        Math.hypot(f[12], f[13], f[14]),
      );
    // Down a street from its middle, where the houses hide all but this street and the crossings.
    const street = at({}, "32_1.6_53_0_0_0_9");
    expect(Math.max(...street)).toBeGreaterThan(250);
    expect(street.length).toBeLessThan(150);
    // From above, up to where the haze is complete.
    for (const reach of [200, 600]) {
      const away = at({ reach }, "32_60_53_0_-0.3_1_9");
      expect(Math.max(...away)).toBeGreaterThan(0.9 * reach);
      expect(Math.max(...away)).toBeLessThan(reach + 3);
    }
  });

  it("does not change the simulation", () => {
    const { sim, camera } = look({ beta: 0.4 });
    const before = sim.getPose();
    const [a, b] = [0, 1].map(() => sceneOf(sim, cells, camera, SIZES));
    expect(a).toEqual(b);
    expect(sim.getPose()).toBe(before);
  });

  it("puts small things only on the fine part of the shadow map", () => {
    const near = standingOn({ part: "near", middle: [30, 53], half: 48 }, cells);
    const far = standingOn({ part: "far", middle: [30, 53], half: 256 }, cells);
    expect(near.things.has("lamp")).toBe(true);
    expect(far.things.has("lamp")).toBe(false);
    expect(count(far.things)).toBeGreaterThan(0);
  });
});

describe("exposure", () => {
  it("is 1 at rest, darker into the glare, and doubles per stop", () => {
    const at = (some: Partial<CityKnobs>): number => {
      const { sim, camera } = look(some);
      return exposureOf(sim.k, camera.boost, camera.fovY, camera.aspect);
    };
    expect(at({})).toBe(1);
    expect(at({ exposure: 2 })).toBe(4);
    expect(at({ beta: 0.8 })).toBeLessThan(0.2);
    expect(at({ beta: 0.8, adapt: false })).toBe(1);
    // Looking back, where eyes adapt as far as they can.
    expect(at({ beta: -0.99 })).toBe(30);
    // The glow of warm walls is glare too when only the colours of sunlight change.
    expect(at({ beta: 0.99, beaming: false, fov: 40 })).toBeLessThan(0.5);
    expect(at({ beta: 0.99, beaming: false, heat: false, fov: 40 })).toBeCloseTo(1, 12);
  });

  it("has a twin or a car, and lit clocks, only on the twins' trip", () => {
    expect(look().scene.figures).toEqual([]);
    expect(look().scene.twin).toBeUndefined();
    // Looking back at home while leaving it, and from there at the car that leaves.
    const travel = look({ twins: "travel", c: 10 }, "32_1.65_53_3.1416_0_0_0_3").scene;
    expect(travel.twin).toBeDefined();
    expect(travel.things.get("clock-home")).toHaveLength(1);
    expect(travel.figures.every((f) => f.kelvin === CLOCK_KELVIN)).toBe(true);
    const home = look({ twins: "home", c: 10 }, "32_1.65_53_0.1_0_0_0_3").scene;
    expect(home.twin).toBeUndefined();
    expect(home.things.get("clock-roof")).toHaveLength(1);
    const coldest = Math.min(...home.figures.map((f) => f.kelvin));
    expect(coldest / CLOCK_KELVIN).toBeCloseTo(0.5, 1);
  });
});
