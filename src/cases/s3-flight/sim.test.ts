import { describe, expect, it } from "vitest";
import * as S3 from "../../math/s3";
import { IDLE_INPUT } from "../../shell/case-host";
import type { InputFrame } from "../../shell/input";
import { FlightSim } from "./sim";
import { TRAIL_CAPACITY, Trail } from "./trail";

const FORWARD: InputFrame = { ...IDLE_INPUT, move: [0, 0, 1] };
const fresh = () => {
  const sim = new FlightSim();
  // Few rods, so that the scene is made quickly.
  const k = { ...sim.k, scene: "8-cell", R: 4, speed: 8 } as const;
  sim.update(0, IDLE_INPUT, k);
  return { sim, k };
};

describe("flying round the 3-sphere", () => {
  it("passes the antipode and comes home without turning round", () => {
    const { sim, k } = fresh();
    const reached: string[] = [];
    let farthest = 0;
    for (let i = 0; i < 600 && !reached.includes("home"); i++) {
      sim.update(1 / 60, FORWARD, k);
      farthest = Math.max(farthest, parseFloat(sim.status()));
      reached.push(...sim.achieved());
    }
    expect(reached).toEqual(["antipode", "home"]);
    expect(sim.events()).toHaveLength(2);
    expect(farthest).toBeCloseTo(Math.PI * k.R, 0);
    // One lap, but for the 3 % of half of it that count as being home.
    expect(sim.progress()).toBeGreaterThan(0.98);
  });

  it("builds the scene again only for the knobs that change it, and stays in place", () => {
    const { sim, k } = fresh();
    sim.update(0.2, FORWARD, k);
    const { scene, ship } = sim;
    sim.update(0, IDLE_INPUT, { ...k, fog: 0.1, speed: 2 });
    expect(sim.scene).toBe(scene);
    sim.update(0, IDLE_INPUT, { ...k, thickness: 0.3 });
    expect(sim.scene).not.toBe(scene);
    ship.forEach((x, i) => expect(sim.ship[i]).toBeCloseTo(x, 12));
  });

  it("starts afresh in another scene", () => {
    const { sim, k } = fresh();
    sim.update(0.2, FORWARD, { ...k, trail: true });
    const { trail } = sim;
    expect(trail.dropped).toBe(1);
    sim.update(0, IDLE_INPUT, { ...k, scene: "16-cell" });
    expect(sim.status()).toBe("0.0 m from the start");
    expect(sim.trail).not.toBe(trail);
  });

  it("puts the chase camera above and behind the ship", () => {
    const { sim, k } = fresh();
    expect(sim.camera).toBe(sim.ship);
    sim.update(0, IDLE_INPUT, { ...k, view: "chase" });
    const seen = S3.apply(S3.inverse(sim.camera), S3.framePosition(sim.ship));
    expect(seen[1]).toBeLessThan(0);
    expect(seen[2]).toBeLessThan(0);
    expect(S3.distance(seen, S3.ORIGIN) * k.R).toBeCloseTo(Math.hypot(0.7, 3), 9);
  });

  it("comes back from a link, and refuses one that is no frame", () => {
    const { sim, k } = fresh();
    sim.update(0.2, { ...FORWARD, look: [0.4, 0.2, 0.1] }, k);
    const { sim: other } = fresh();
    expect(other.setPose(sim.getPose())).toBe(true);
    sim.ship.forEach((x, i) => expect(other.ship[i]).toBeCloseTo(x, 5));
    // A jump leaves no trail behind; a refused one changes nothing.
    other.update(0, IDLE_INPUT, { ...k, trail: true });
    const { trail } = other;
    expect(trail.dropped).toBe(1);
    expect(other.setPose(sim.getPose())).toBe(true);
    expect(other.trail.dropped).toBe(0);
    expect(other.setPose(new Array(16).fill(0).join("_"))).toBe(false);
  });
});

describe("the trail", () => {
  it("drops a crumb only after 35 cm, and keeps the newest ones", () => {
    const trail = new Trail();
    const R = 10;
    const at = (metres: number) => S3.translation(S3.tangentAtOrigin(0, 0, -metres / R));
    trail.follow(at(0), R);
    trail.follow(at(0.3), R);
    expect(trail.dropped).toBe(1);
    trail.follow(at(0.4), R);
    expect(trail.dropped).toBe(2);
    const first = trail.at(0);
    for (let i = 2; i <= TRAIL_CAPACITY; i++) trail.follow(at(0.4 * i), R);
    expect(trail.dropped).toBe(TRAIL_CAPACITY + 1);
    expect(trail.at(0)).not.toBe(first);
  });
});
