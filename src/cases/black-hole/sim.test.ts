import { describe, expect, it } from "vitest";
import { hamiltonian, lower, metric, radius, staticVelocity } from "../../bh/kerr";
import type { Case, KnobValues, Posable } from "../../shell/case";
import { IDLE_INPUT } from "../../shell/case-host";
import type { InputFrame } from "../../shell/input";
import { defaultsOf } from "../../shell/knobs";
import { blackHoleCase } from "./bh-case";
import { BH_KNOBS, type BhKnobs } from "./knobs";
import { BhSim } from "./sim";

/** A simulation, and knobs with which its ship falls freely. */
const falling = (some: Partial<BhKnobs> = {}): { c: BhSim; k: BhKnobs } => ({
  c: new BhSim(),
  k: { ...defaultsOf(BH_KNOBS), motion: "fall", ...some },
});

const input = (move: [number, number, number]): InputFrame =>
  ({ move, look: [0, 0, 0], boost: true, actions: new Set() }) as unknown as InputFrame;

const at = (c: BhSim): [number, number, number] => [c.state[1], c.state[2], c.state[3]];

const norm = (c: BhSim, a: number) =>
  hamiltonian(a, c.getPose().split("_").map(Number).slice(0, 8));

describe("black hole: the ship's 4-velocity", () => {
  it("stays a unit vector under hard thrust", () => {
    for (const spin of [0, 0.9]) {
      const { c, k } = falling({ spin, speed: 10, timeScale: 10 });
      for (let i = 0; i < 30; i++) c.update(1 / 60, input([1, 0, i % 2]), k);
      expect(norm(c, spin)).toBeCloseTo(-0.5, 2);
    }
  });

  it("is repaired in a link that carries a drifted one", () => {
    const { c, k } = falling();
    c.update(0, input([0, 0, 0]), k);
    const pose =
      "45.2682_-0.723221_0_0.101642_-3.13423_2.95633_0_-0.415486_0_-1_0_0.139173_0_0.990268_-0.990268_0_0.139173_1";
    expect(hamiltonian(0, pose.split("_").map(Number).slice(0, 8))).toBeCloseTo(-0.4858, 3);
    expect(c.setPose(pose)).toBe(true);
    expect(norm(c, 0)).toBeCloseTo(-0.5, 3);
  });
});

describe("black hole: the orbit button", () => {
  const radiusOf = (c: BhSim, a: number): number => {
    const [, x, y, z] = c.getPose().split("_").map(Number);
    return radius(a, x, y, z);
  };

  it("holds the distance from a spinning hole, from the start view", () => {
    for (const spin of [0, 0.6, 0.9]) {
      const { c, k } = falling({ spin, timeScale: 10 });
      c.update(0, input([0, 0, 0]), k);
      const r0 = radiusOf(c, spin);
      c.onButton("orbit");
      expect(c.achieved()).toContain("orbit");
      let min = r0;
      let max = r0;
      // 100 s at ten times speed: 1000 M, several turns even at the start distance.
      for (let i = 0; i < 6000; i++) {
        c.update(1 / 60, input([0, 0, 0]), k);
        const r = radiusOf(c, spin);
        min = Math.min(min, r);
        max = Math.max(max, r);
      }
      expect(max - min).toBeLessThan(0.01 * r0);
    }
  });

  it("says so where no orbit exists, and leaves the ship alone", () => {
    const { c, k } = falling({ spin: 0 });
    c.update(0, input([0, 0, 0]), k);
    // Hovering at r = 2.5 M, inside the light orbit at 3 M.
    const p = lower(metric(0, 2.5, 0, 0), staticVelocity(0, 2.5, 0, 0));
    const pose = [0, 2.5, 0, 0, ...p, 0, 1, 0, 0, 0, 1, 1, 0, 0, 0].join("_");
    expect(c.setPose(pose)).toBe(true);
    c.achieved();
    const before = c.getPose();
    c.onButton("orbit");
    expect(c.achieved()).not.toContain("orbit");
    expect(c.getPose()).toBe(before);
  });
});

describe("black hole: a pose from a link", () => {
  it("is refused when its axes are no axes, and the ship stays where it was", () => {
    const { c, k } = falling();
    c.update(0, input([0, 0, 0]), k);
    const before = c.getPose();
    const xs = before.split("_");
    const zeroAxes = [...xs.slice(0, 8), ...new Array<string>(9).fill("0"), xs[17]].join("_");
    expect(c.setPose(zeroAxes)).toBe(false);
    expect(c.getPose()).toBe(before);
    expect(c.setPose(before)).toBe(true);
  });
});

describe("black hole: the clock far away", () => {
  it("runs on while the ship hovers, faster than the ship's own", () => {
    const c = new BhSim();
    const k = { ...defaultsOf(BH_KNOBS), timeScale: 6 };
    c.update(0, input([0, 0, 0]), k);
    const start = c.time;
    c.update(10, input([0, 0, 0]), k);
    // At 30 M, 60 M of the ship's time are 60 / √(1 − 2/30) far away.
    expect(c.time - start).toBeCloseTo(60 / Math.sqrt(1 - 2 / 30), 2);
  });

  it("goes with the ship's worldline in free fall", () => {
    const { c, k } = falling({ timeScale: 6 });
    c.update(0, input([0, 0, 0]), k);
    const [start, t] = [c.time, c.state[0]];
    c.update(0.1, input([0, 0, 0]), k);
    expect(c.time - start).toBeCloseTo(c.state[0] - t, 9);
    expect(c.time - start).toBeGreaterThan(0.6);
  });
});

describe("black hole: hovering", () => {
  const hover = (some: Partial<BhKnobs> = {}): { c: BhSim; k: BhKnobs } =>
    falling({ motion: "hover", ...some });

  it("holds the ship in place, and the keys shift it", () => {
    const { c, k } = hover();
    for (let i = 0; i < 60; i++) c.update(1 / 60, input([0, 0, 0]), k);
    expect(radius(0, ...at(c))).toBeCloseTo(30, 6);
    // Forward for 2 s at 0.5 M per second, four times that with Shift.
    for (let i = 0; i < 120; i++) c.update(1 / 60, input([0, 0, 1]), k);
    expect(radius(0, ...at(c))).toBeCloseTo(26, 6);
  });

  it("ends where no rocket can hold the ship, and the fall goes through the horizon", () => {
    const { c, k } = hover({ speed: 10 });
    c.update(0, input([0, 0, 0]), k);
    for (let i = 0; i < 1200 && !c.falling; i++) c.update(1 / 60, input([0, 0, 1]), k);
    expect(c.falling).toBe(true);
    expect(radius(0, ...at(c))).toBeGreaterThan(2);
    expect(c.events()[0]).toMatch(/you are falling freely now/);
    for (let i = 0; i < 600 && radius(0, ...at(c)) > 2; i++) c.update(1 / 60, input([0, 0, 0]), k);
    expect(c.achieved()).toContain("horizon");
    expect(c.status()).toMatch(/inside the horizon/);
  });

  it("ends when the Ship knob changes, and starts again when it changes back", () => {
    const { c, k } = hover();
    c.update(0, input([0, 0, 0]), k);
    c.onButton("orbit");
    expect(c.falling).toBe(true);
    c.update(0, input([0, 0, 0]), { ...k, motion: "fall" });
    c.update(0, input([0, 0, 0]), k);
    expect(c.falling).toBe(false);
  });
});

describe("black hole: a star", () => {
  it("sends a ship that hits its surface back to the start", () => {
    const { c, k } = falling({ body: "star", timeScale: 40, starRadius: 6 });
    for (let i = 0; i < 600; i++) {
      c.update(1 / 60, input([0, 0, 0]), k);
      expect(radius(0, ...at(c))).toBeGreaterThan(6);
      if (c.events().length > 0) return expect(radius(0, ...at(c))).toBeCloseTo(30, 6);
    }
    expect.unreachable("the ship never came down");
  });
});

describe("black hole: a knob that the panel changes", () => {
  it("leaves the ship where it is for another spin, and ends an orbit for another motion", () => {
    const world = blackHoleCase();
    // One object, changed in place, as the shell does it.
    const values = { ...defaultsOf(BH_KNOBS) } as KnobValues;
    const pose = (): string => (world as Case & Posable).getPose();
    const placeIn = (p: string): string[] => p.split("_").slice(1, 4);
    world.update(0, IDLE_INPUT, values);
    const start = pose();
    world.update(1, { ...IDLE_INPUT, move: [0, 0, 1] }, values);
    const moved = pose();
    expect(moved).not.toBe(start);
    values.spin = 0.5;
    world.update(0, IDLE_INPUT, values);
    expect(placeIn(pose())).toEqual(placeIn(moved));
    world.onButton!("orbit");
    expect(world.status!()).toMatch(/free fall/);
    values.motion = "fall";
    world.update(0, IDLE_INPUT, values);
    values.motion = "hover";
    world.update(0, IDLE_INPUT, values);
    expect(world.status!()).toMatch(/hovering/);
  });
});

describe("black hole: another centre under the ship", () => {
  /** Drags the spin slider there and back in small steps, with no time passing. */
  const drag = (c: BhSim, k: BhKnobs, to: number): void => {
    const from = k.spin;
    for (let i = 1; i <= 400; i++) {
      const s = i <= 200 ? i / 200 : (400 - i) / 200;
      c.update(0, input([0, 0, 0]), { ...k, spin: from + s * (to - from) });
    }
  };
  /** A ship at x (M), in the equator's plane, at rest. */
  const place = (c: BhSim, a: number, pos: [number, number, number], falls: boolean): void => {
    const p = lower(metric(a, ...pos), staticVelocity(a, ...pos));
    const pose = [0, ...pos, ...p, 0, 1, 0, 0, 0, 1, 1, 0, 0, falls ? 1 : 0].join("_");
    expect(c.setPose(pose)).toBe(true);
  };

  it("keeps place, view and speed of a falling ship, and a dragged slider does not drift", () => {
    const { c, k } = falling({ timeScale: 10 });
    c.update(0, input([0, 0, 0]), k);
    c.onButton("orbit");
    for (let i = 0; i < 200; i++) c.update(1 / 60, input([0, 0, 1]), k);
    const before = Array.from(c.state);
    const looks = c.axes;
    c.update(0, input([0, 0, 0]), { ...k, spin: 0.998 });
    expect(Array.from(c.state).slice(1, 4)).toEqual(before.slice(1, 4));
    expect(c.axes).toEqual(looks);
    expect(hamiltonian(0.998, c.state)).toBeCloseTo(-0.5, 9);
    c.update(0, input([0, 0, 0]), k);
    drag(c, k, 0.998);
    before.forEach((x, i) => i > 0 && expect(c.state[i]).toBeCloseTo(x, 9));
  });

  it("does so inside the horizon too", () => {
    const { c, k } = falling({ spin: 0.5 });
    c.update(0, input([0, 0, 0]), k);
    c.setPose("0_-1.5_0_0.4_-1_1.2_0_0_0_1_0_0_0_1_1_0_0_1");
    const before = Array.from(c.state);
    drag(c, k, 0.8);
    before.forEach((x, i) => i > 0 && expect(c.state[i]).toBeCloseTo(x, 9));
  });

  it("lifts a hovering ship only as far as it must", () => {
    const { c, k } = falling({ motion: "hover", spin: 0.998 });
    c.update(0, input([0, 0, 0]), k);
    // On the axis of a fast hole a ship can hover at 1.6 M. Without spin that is inside the horizon.
    place(c, 0.998, [0, 0, 1.6], false);
    c.update(0, input([0, 0, 0]), { ...k, spin: 0 });
    expect(c.falling).toBe(false);
    expect(at(c)[0]).toBe(0);
    expect(at(c)[2]).toBeGreaterThan(2.1);
    expect(at(c)[2]).toBeLessThan(2.25);
    // A star of 6 M reaches further out still.
    c.update(0, input([0, 0, 0]), { ...k, body: "star", starRadius: 6 });
    expect(at(c)[2]).toBeGreaterThan(6.3);
    expect(at(c)[2]).toBeLessThan(6.4);
  });

  it("starts anew where a falling ship cannot be", () => {
    const { c, k } = falling();
    c.update(0, input([0, 0, 0]), k);
    place(c, 0, [4, 0, 0], true);
    c.update(0, input([0, 0, 0]), { ...k, body: "star", starRadius: 6 });
    expect(radius(0, ...at(c))).toBeCloseTo(30, 6);
    expect(c.events()[0]).toMatch(/Back to the start/);
  });
});

describe("black hole: free fall when time runs fast", () => {
  it("keeps an orbit close to the hole", () => {
    const { c, k } = falling({ spin: 0.94, timeScale: 200 });
    c.update(0, input([0, 0, 0]), k);
    const p = lower(metric(0.94, 0, 0, 7), staticVelocity(0.94, 0, 0, 7));
    expect(c.setPose([0, 0, 0, 7, ...p, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1].join("_"))).toBe(true);
    c.onButton("orbit");
    for (let i = 0; i < 120; i++) c.update(1 / 30, input([0, 0, 0]), k);
    expect(c.events()).toEqual([]);
    expect(radius(0.94, ...at(c))).toBeCloseTo(7, 1);
  });

  it("slows down at once behind the horizon, and ends at the inner one", () => {
    const { c, k } = falling({ spin: 0.998, timeScale: 200 });
    c.update(0, input([0, 0, 0]), k);
    let seen = 0;
    for (let i = 0; i < 2000 && c.events().length < 1; i++) c.update(1 / 30, input([0, 0, 0]), k);
    expect(c.achieved()).toContain("horizon");
    while (/inside/.test(c.status()) && seen < 1000) {
      expect(c.state.every(Number.isFinite)).toBe(true);
      c.update(1 / 30, input([0, 0, 0]), k);
      seen++;
    }
    expect(seen).toBeGreaterThan(3);
    expect(c.events()[0]).toMatch(/inner horizon/);
  });
});

describe("black hole: links to places near the horizon", () => {
  const link = (a: number, r: number, falls: number) => {
    const p = lower(metric(a, r, 0, 0), [1, 0, 0, 0]);
    return [0, r, 0, 0, ...p, 0, 1, 0, 0, 0, 1, 1, 0, 0, falls].join("_");
  };
  it("open inside it for a ship that falls because of its knob", () => {
    const { c, k } = falling();
    c.update(0, input([0, 0, 0]), k);
    expect(
      c.setPose(
        "0_-1.5_0_0_-0.4_1_0_0_0_0_1_0_0_0_1_1_0_0_0"
          .split("_")
          .slice(0, 8)
          .concat("0_1_0_0_0_1_1_0_0_0".split("_"))
          .join("_"),
      ),
    ).toBe(true);
    expect(c.status()).toMatch(/inside the horizon/);
  });
  it("are refused where a ship would have to hover in the ergosphere", () => {
    const { c, k } = falling({ motion: "hover", spin: 0.94 });
    c.update(0, input([0, 0, 0]), k);
    expect(c.setPose(link(0.94, 1.9, 0))).toBe(false);
    expect(c.setPose(link(0.94, 3, 0))).toBe(true);
  });
});
