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
    expect(reached).toEqual(["swung"]);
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

describe("flying for real", () => {
  const start = () => {
    const sim = new WormholeSim();
    const k = { ...sim.k, flight: "real" } as const;
    sim.update(0, IDLE_INPUT, k);
    return { sim, k };
  };
  const betaOf = (sim: WormholeSim) => Math.hypot(...sim.velocity);

  it("keeps its speed when the key is let go, and shows it in the picture", () => {
    const { sim, k } = start();
    for (let i = 0; i < 120; i++) sim.update(1 / 60, FORWARD, k);
    const beta = betaOf(sim);
    // Thrust 0.3 × 4 for two units of the ship's own time.
    expect(beta).toBeCloseTo(Math.tanh(2.4), 6);
    const { l } = sim.ship;
    for (let i = 0; i < 60; i++) sim.update(1 / 60, IDLE_INPUT, k);
    expect(betaOf(sim)).toBeCloseTo(beta, 9);
    expect(l - sim.ship.l).toBeCloseTo(Math.sinh(2.4), 3);
    expect(cameraFrame(sim)[0][3]).toBeCloseTo(Math.cosh(2.4), 4);
    expect(sim.speed().value).toBe("0.98 c");
  });

  it("goes slower in slow motion, but no less fast", () => {
    const [a, b] = [start(), start()];
    for (let i = 0; i < 60; i++) a.sim.update(1 / 60, FORWARD, a.k);
    for (let i = 0; i < 600; i++) b.sim.update(1 / 60, FORWARD, { ...b.k, timeScale: 0.1 });
    expect(betaOf(b.sim)).toBeCloseTo(betaOf(a.sim), 6);
    expect(b.sim.ship.l).toBeCloseTo(a.sim.ship.l, 3);
  });

  it("does not let the view boost, which is hidden then, into the picture", () => {
    const { sim, k } = start();
    sim.update(0, IDLE_INPUT, { ...k, beta: 0.9 });
    expect(cameraFrame(sim)[0][3]).toBe(1);
  });

  it("stops the ship when the way of flying changes", () => {
    const { sim, k } = start();
    for (let i = 0; i < 60; i++) sim.update(1 / 60, FORWARD, k);
    sim.update(0, IDLE_INPUT, { ...k, flight: "calm" });
    expect(sim.velocity).toEqual([0, 0, 0]);
    expect(cameraFrame(sim)[0][3]).toBe(1);
  });

  it("explains the top speed once", () => {
    const { sim, k } = start();
    const { news } = fly(sim, FORWARD, () => sim.ship.l < -300);
    expect(news.filter((n) => n.includes("cuts out"))).toHaveLength(1);
    expect(k.flight).toBe("real");
  });

  it("puts its velocity into links, and still reads those without one", () => {
    const { sim, k } = start();
    for (let i = 0; i < 120; i++) sim.update(1 / 60, { ...FORWARD, look: [0.001, 0, 0] }, k);
    const other = start().sim;
    expect(other.setPose(sim.getPose())).toBe(true);
    other.velocity.forEach((v, i) => expect(v).toBeCloseTo(sim.velocity[i], 5));
    expect(other.setPose(new WormholeSim().getPose())).toBe(true);
    expect(other.velocity).toEqual([0, 0, 0]);
    // A link can not ask for more than the engine gives.
    const place = new WormholeSim().getPose();
    expect(other.setPose(`${place}_0_0_-1e9`)).toBe(true);
    expect(betaOf(other)).toBeLessThan(1);
    // Looking around ignores a velocity.
    const calm = new WormholeSim();
    expect(calm.setPose(sim.getPose())).toBe(true);
    expect(calm.velocity).toEqual([0, 0, 0]);
  });
});

describe("the wormhole's picture", () => {
  const { k, ship, velocity } = new WormholeSim();

  it("ignores the throat's length in the Ellis shape, which has none", () => {
    const ellis = { ...k, shape: "ellis" } as const;
    expect(shapeOf({ ...ellis, length: 3 }).a).toBe(0);
    expect(planetOf({ ...ellis, length: 3 })).toEqual(planetOf({ ...ellis, length: 0 }));
    expect(planetOf({ ...k, object: "none" })).toBeUndefined();
  });

  it("boosts the camera towards decreasing ℓ, whichever way it looks", () => {
    const beta = 0.6;
    const [u] = cameraFrame({ k: { ...k, beta, boostDir: "throat" }, ship, velocity });
    expect(u[3]).toBeCloseTo(1.25, 12);
    expect(dot3([u[0], u[1], u[2]], ship.n)).toBeCloseTo(-0.75, 12);
  });
});
