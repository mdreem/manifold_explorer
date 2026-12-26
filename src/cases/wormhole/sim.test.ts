import { describe, expect, it } from "vitest";
import { IDLE_INPUT } from "../../shell/case-host";
import type { InputFrame } from "../../shell/input";
import { dot3 } from "../../shell/motion";
import { cameraFrame, planetOf, shapeOf } from "./scene";
import { WormholeSim } from "./sim";

const FORWARD: InputFrame = { ...IDLE_INPUT, move: [0, 0, 1], boost: true };
const BACK: InputFrame = { ...FORWARD, move: [0, 0, -1] };

/** Flies until `done`, and returns what was achieved and said on the way. */
function fly(sim: WormholeSim, input: InputFrame, done: () => boolean) {
  const reached: string[] = [];
  const news: string[] = [];
  for (let i = 0; i < 3000 && !done(); i++) {
    sim.update(1 / 60, input, sim.k);
    reached.push(...sim.achieved());
    news.push(...sim.events());
  }
  expect(done()).toBe(true);
  return { reached, news };
}

describe("flying through the wormhole", () => {
  it("leads into the other universe and back, and says so", () => {
    const sim = new WormholeSim();
    sim.update(0, IDLE_INPUT, sim.k);
    expect(sim.status()).toBe("6.50 from the throat · home side");
    const there = fly(sim, FORWARD, () => sim.ship.l < -5);
    expect(there.reached).toEqual(["through"]);
    expect(there.news).toHaveLength(1);
    expect(sim.status()).toMatch(/far side/);
    const home = fly(sim, BACK, () => sim.ship.l > 5);
    expect(home.reached).toEqual(["back"]);
    expect(home.news).toHaveLength(1);
  });

  it("explains a flight that swings round the throat", () => {
    const sim = new WormholeSim();
    // Aimed past the throat: b = r·sin α is a little more than its radius.
    sim.update(0, { ...IDLE_INPUT, look: [0.2, 0, 0] }, sim.k);
    let near = false;
    const { reached, news } = fly(sim, FORWARD, () => {
      near ||= sim.ship.l < 1.5;
      return near && sim.ship.l > 5;
    });
    expect(reached).toEqual([]);
    expect(news).toHaveLength(1);
    expect(news[0]).toMatch(/swung around/);
  });

  it("starts where the first knobs put it, and stays put when they change later", () => {
    const sim = new WormholeSim();
    const k = { ...sim.k, rho: 2, length: 1 };
    sim.update(0, IDLE_INPUT, k);
    expect(sim.ship.l).toBe(13);
    sim.update(0, IDLE_INPUT, { ...k, rho: 3 });
    expect(sim.ship.l).toBe(13);
  });

  it("comes back from a link on the far side without news", () => {
    const sim = new WormholeSim();
    fly(sim, FORWARD, () => sim.ship.l < -3);
    const other = new WormholeSim();
    other.update(0, IDLE_INPUT, other.k);
    expect(other.setPose(sim.getPose())).toBe(true);
    other.update(0, IDLE_INPUT, other.k);
    expect(other.ship.l).toBeCloseTo(sim.ship.l, 4);
    expect([...other.events(), ...other.achieved()]).toEqual([]);
    expect(other.setPose(new Array(13).fill(0).join("_"))).toBe(false);
  });
});

describe("the wormhole's picture", () => {
  const { k, ship } = new WormholeSim();

  it("ignores the throat's length in the Ellis shape, which has none", () => {
    const ellis = { ...k, shape: "ellis" } as const;
    expect(shapeOf({ ...ellis, length: 3 }).a).toBe(0);
    expect(planetOf({ ...ellis, length: 3 })).toEqual(planetOf({ ...ellis, length: 0 }));
    expect(planetOf({ ...k, object: "none" })).toBeUndefined();
  });

  it("boosts the camera towards decreasing ℓ, whichever way it looks", () => {
    const beta = 0.6;
    const [u] = cameraFrame({ ...k, beta, boostDir: "throat" }, ship);
    expect(u[3]).toBeCloseTo(1.25, 12);
    expect(dot3([u[0], u[1], u[2]], ship.n)).toBeCloseTo(-0.75, 12);
  });
});
