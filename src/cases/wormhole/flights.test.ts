import { describe, expect, it } from "vitest";
import { IDLE_INPUT } from "../../shell/case-host";
import { type Vec3, dot3 } from "../../shell/motion";
import { decodeKnobs, decodePose } from "../../shell/url-state";
import { TourRun } from "../../shell/tour-run";
import { radius } from "../../wormhole/geometry";
import { tours } from "../tours";
import * as flights from "./flights";
import { WORMHOLE_KNOBS, type WormholeKnobs } from "./knobs";
import { planetOf, seenAtRest, shapeOf } from "./scene";
import { WormholeSim } from "./sim";

const FRAME = 1 / 60;
const DEGREES = 180 / Math.PI;

function begin(at: string, knobs: Partial<WormholeKnobs> = {}): WormholeSim {
  const sim = new WormholeSim();
  sim.update(0, IDLE_INPUT, { ...sim.k, flight: "real", ...knobs });
  expect(sim.setPose(decodePose(at, sim.poseVersion)!)).toBe(true);
  return sim;
}

/** How far the ship is from the planet's centre, in planet radii; far from the throat space is flat. */
function toPlanet({ k, ship }: WormholeSim): number {
  const planet = planetOf(k)!;
  if (ship.l > -4) return Infinity;
  const [r, p] = [ship.l, planet.l].map((l) => radius(shapeOf(k), l)[0]);
  return Math.hypot(...ship.n.map((x, i) => r * x - p * planet.m[i])) / planet.size;
}

/** Lets the ship coast: what happened, how far round the throat it went, how close to the planet. */
function coast(sim: WormholeSim, seconds: number) {
  const reached: string[] = [];
  let turned = 0;
  let nearest = Infinity;
  for (let t = 0; t < seconds; t += FRAME) {
    const before = sim.ship.n;
    sim.update(FRAME, IDLE_INPUT, sim.k);
    turned += Math.acos(Math.min(1, dot3(before, sim.ship.n))) * DEGREES;
    nearest = Math.min(nearest, toPlanet(sim));
    reached.push(...sim.achieved());
  }
  return { reached, turned, nearest, l: sim.ship.l };
}

describe("the ready-made flights", () => {
  it("lead straight through and close past the planet", () => {
    const f = coast(begin(flights.PAST_THE_PLANET, { timeScale: 0.5 }), 25);
    expect(f.reached).toEqual(["through"]);
    expect(f.turned).toBeLessThan(0.1);
    expect(f.nearest).toBeGreaterThan(1.2);
    expect(f.nearest).toBeLessThan(2);
  });

  it("lead nearly once round and home, or through if aimed a little further in", () => {
    const back = coast(begin(flights.FLUNG_BACK), 40);
    expect(back.reached).toEqual(["swung"]);
    expect(back.turned).toBeGreaterThan(330);
    expect(back.turned).toBeLessThan(360);
    const through = coast(begin(flights.JUST_THROUGH), 40);
    expect(through.reached).toEqual(["through"]);
    expect(through.turned).toBeGreaterThan(400);
    expect(through.nearest).toBeGreaterThan(2);
    // Both look along their way: the angle between the two aims.
    const [a, b] = [flights.FLUNG_BACK, flights.JUST_THROUGH].map((at) => begin(at).ship.axes[2]);
    expect(Math.acos(dot3(a, b)) * DEGREES).toBeCloseTo(0.64, 1);
  });

  it("follow the same way at any speed", () => {
    const slow = begin(flights.JUST_THROUGH);
    const pose = flights.JUST_THROUGH.split("_");
    // γv of 0.99 c in place of 0.6 c.
    const fast = begin([...pose.slice(0, -1), "-7.0179"].join("_"));
    coast(slow, 20);
    // The same distance: the times are as 1 to the ratio of γv.
    fast.update(0, IDLE_INPUT, { ...fast.k, timeScale: 0.75 / 7.0179 });
    coast(fast, 20);
    expect(Math.hypot(...fast.velocity)).toBeCloseTo(0.99, 4);
    expect(fast.ship.l).toBeCloseTo(slow.ship.l, 3);
    expect(dot3(fast.ship.n, slow.ship.n)).toBeCloseTo(1, 5);
  });

  it("wind through a long throat", () => {
    const f = coast(begin(flights.CORKSCREW, { length: 5 }), 40);
    expect(f.reached).toEqual(["through"]);
    expect(f.turned).toBeGreaterThan(500);
    expect(f.nearest).toBeGreaterThan(2);
  });

  it("lead through backwards, with home in view", () => {
    const sim = begin(flights.LOOKING_BACK, { timeScale: 3 });
    const f = coast(sim, 25);
    expect(f.reached).toEqual(["through"]);
    const forward = sim.ship.axes[2].map((x) => -x) as Vec3;
    // On the far side the throat lies towards increasing ℓ.
    expect(dot3(forward, sim.ship.n)).toBeCloseTo(1, 4);
    expect(f.nearest).toBeGreaterThan(1.2);
  });
});

describe("the flights through a long throat", () => {
  const long = { length: 5 };

  it("have the planet in line in the throat, which makes rings of it, and then lead past it", () => {
    const sim = begin(flights.PLANET_AS_RINGS, { ...long, timeScale: 1.3, objectSize: 2 });
    const planet = planetOf(sim.k)!;
    const off = () => Math.acos(Math.min(1, dot3(sim.ship.n, planet.m)));
    // A ring is whole as long as the line through the centre meets the planet.
    const covers = Math.asin(planet.size / radius(shapeOf(sim.k), planet.l)[0]);
    while (sim.ship.l > 0) sim.update(FRAME, IDLE_INPUT, sim.k);
    expect(off()).toBeLessThan(0.02 * covers);
    while (sim.ship.l > -4) sim.update(FRAME, IDLE_INPUT, sim.k);
    expect(off()).toBeLessThan(covers);
    const f = coast(sim, 25);
    expect(f.nearest).toBeGreaterThan(1.15);
    expect(f.nearest).toBeLessThan(2);
  });

  it("go round more than four times, where the short throat gives about one turn", () => {
    const f = coast(begin(flights.FOUR_TIMES_ROUND, long), 40);
    expect(f.reached).toEqual(["through"]);
    expect(f.turned).toBeGreaterThan(4 * 360);
    expect(f.nearest).toBeGreaterThan(2);
    // The same b in the short throat: the ship starts where r is the same, 4.5 closer.
    const pose = flights.FOUR_TIMES_ROUND.replace("p1_9_", "p1_4.5_");
    const short = coast(begin(pose), 40);
    expect(short.reached).toEqual(["through"]);
    expect(short.turned / 360).toBeGreaterThan(0.9);
    expect(short.turned / 360).toBeLessThan(1.4);
  });

  it("keep the far end in the middle of the picture while the ship winds", () => {
    const sim = begin(flights.EYES_ON_THE_EXIT, long);
    while (sim.ship.l > 0) sim.update(FRAME, IDLE_INPUT, sim.k);
    const seen = seenAtRest(sim, sim.ship.axes[2].map((x) => -x) as Vec3);
    // Down the tunnel is towards decreasing ℓ.
    expect(Math.acos(-dot3(seen, sim.ship.n)) * DEGREES).toBeLessThan(1);
    expect(coast(sim, 20).nearest).toBeGreaterThan(2);
  });

  it("lead past the planet at 0.97 c", () => {
    const f = coast(begin(flights.BOTH_AHEAD, { ...long, timeScale: 0.3 }), 30);
    expect(f.reached).toEqual(["through"]);
    expect(f.nearest).toBeGreaterThan(1.2);
    expect(f.nearest).toBeLessThan(2);
  });
});

describe("the tours of the flights", () => {
  it.each(["wormhole-flights", "long-throat"])("%s does what each caption says in time", (id) => {
    const tour = tours.find((t) => t.id === id)!;
    const sim = new WormholeSim();
    let k = decodeKnobs(new URLSearchParams(tour.params), WORMHOLE_KNOBS) as WormholeKnobs;
    sim.update(0, IDLE_INPUT, k);
    const run = new TourRun(tour, (key) => k[key as keyof WormholeKnobs]);
    let nearest = Infinity;
    const enter = (i: number) => {
      k = { ...k, ...run.enter(i) };
      sim.update(0, IDLE_INPUT, k);
      const { at } = run.stepDef;
      if (at) expect(sim.setPose(decodePose(at, sim.poseVersion)!)).toBe(true);
    };
    enter(0);
    let total = 0;
    while (!run.isLast) {
      const { until } = run.stepDef;
      const reached: string[] = [];
      let done = false;
      while (!done) {
        sim.update(FRAME, IDLE_INPUT, k);
        const now = sim.achieved();
        reached.push(...now);
        run.observe(now);
        ({ done } = run.tick(FRAME));
        total += FRAME;
        if (run.step === 1) nearest = Math.min(nearest, toPlanet(sim));
      }
      expect(reached, run.stepDef.caption).toEqual(until ? [until] : []);
      // The planet is passed while the caption about it is there.
      if (id === "wormhole-flights" && run.step === 1) expect(nearest).toBeLessThan(2);
      enter(run.step + 1);
    }
    expect(total).toBeLessThan(120);
  });
});
