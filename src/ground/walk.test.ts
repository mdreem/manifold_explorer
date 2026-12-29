import { describe, expect, it } from "vitest";
import * as S3 from "../math/s3";
import { IDLE_INPUT } from "../shell/case-host";
import type { InputFrame } from "../shell/input";
import { SphereWall, type WallPose } from "./sphere-wall";
import { Walk, type WalkKnobs } from "./walk";

/** On a great sphere, where the wall looks flat, in a space large enough to jump and fly in. */
const R = 40;
const START: WallPose = { u: [0, 0, 1], t: [1, 0, 0], h: 0 };
const KNOBS: WalkKnobs = { g: 9.8, crowd: 0, walkSpeed: 1.4, flySpeed: 6 };
const begin = (): Walk<WallPose> =>
  new Walk({ ground: new SphereWall(Math.PI / 2), unit: R, start: START });

const move = (right: number, up: number, forward: number): InputFrame => ({
  ...IDLE_INPUT,
  move: [right, up, forward],
});
const FORWARD = move(0, 0, 1);
const TOGGLE: InputFrame = { ...IDLE_INPUT, actions: new Set(["toggleFly"]) };

function run(walk: Walk<WallPose>, seconds: number, input: InputFrame, k = KNOBS, fps = 60): void {
  for (let i = 0; i < Math.round(seconds * fps); i++) walk.update(1 / fps, input, k);
}
const metres = (a: Walk<WallPose>, b: Walk<WallPose>): number =>
  R *
  S3.distance(S3.framePosition(a.body as S3.S3Isometry), S3.framePosition(b.body as S3.S3Isometry));

describe("walking", () => {
  it("goes as far as its speed says, and three times that with Shift", () => {
    const [walk, sprint] = [begin(), begin()];
    run(walk, 2, FORWARD);
    run(sprint, 2, { ...FORWARD, boost: true });
    expect(metres(walk, begin())).toBeCloseTo(2.8, 4);
    expect(metres(sprint, begin())).toBeCloseTo(8.4, 4);
    expect(walk.walked).toBeCloseTo(2.8, 6);
    expect(walk.speed).toBeCloseTo(1.4, 6);
  });

  it("comes to the same place at any frame rate", () => {
    const [slow, fast] = [24, 144].map((fps) => {
      const walk = begin();
      run(walk, 1, FORWARD, KNOBS, fps);
      return walk;
    });
    expect(metres(slow, fast)).toBeLessThan(1e-6);
  });

  it("jumps about a metre and comes down again", () => {
    const walk = begin();
    walk.update(1 / 60, move(0, 1, 0), KNOBS);
    let highest = 0;
    for (let i = 0; i < 120; i++) {
      walk.update(1 / 60, IDLE_INPUT, KNOBS);
      highest = Math.max(highest, walk.height);
    }
    expect(highest).toBeGreaterThan(0.9);
    expect(highest).toBeLessThan(1.1);
    expect(walk.height).toBe(0);
  });

  it("without gravity, floats up and stays up", () => {
    const walk = begin();
    const weightless = { ...KNOBS, g: 0 };
    run(walk, 1, move(0, 1, 0), weightless);
    run(walk, 1, IDLE_INPUT, weightless);
    expect(walk.height).toBeGreaterThan(3);
    expect(walk.controls().lines.some((l) => l.actions?.includes("down"))).toBe(true);
    // Down again, and no further than the ground.
    run(walk, 5, move(0, -1, 0), weightless);
    expect(walk.height).toBe(0);
    run(walk, 1, IDLE_INPUT, weightless);
    expect(walk.height).toBe(0);
  });
});

describe("flying", () => {
  it("takes off, tells its height, and lands on the ground", () => {
    const walk = begin();
    walk.update(1 / 60, TOGGLE, KNOBS);
    expect(walk.flying).toBeDefined();
    run(walk, 2, move(0, 1, 0));
    expect(walk.height).toBeGreaterThan(10);
    run(walk, 4, move(0, -1, 0));
    expect(walk.flying).toBeUndefined();
    expect(walk.height).toBe(0);
  });

  it("does not pass through the ground in the fastest dive", () => {
    const walk = begin();
    walk.update(1 / 60, TOGGLE, KNOBS);
    run(walk, 1, move(0, 1, 0));
    run(walk, 3, { ...move(0, -1, 0), boost: true }, { ...KNOBS, flySpeed: 30 }, 20);
    expect(walk.flying).toBeUndefined();
    expect(walk.height).toBe(0);
  });

  it("falls when it is switched off in the air", () => {
    const walk = begin();
    walk.update(1 / 60, TOGGLE, KNOBS);
    run(walk, 1, move(0, 1, 0));
    const { height } = walk;
    walk.update(1 / 60, TOGGLE, KNOBS);
    expect(walk.flying).toBeUndefined();
    expect(walk.height).toBeCloseTo(height, 0);
    run(walk, 3, IDLE_INPUT);
    expect(walk.height).toBe(0);
  });
});

describe("the crowd", () => {
  it("comes in whole people, also for a link that asks for half a one", () => {
    const walk = begin();
    walk.update(0, IDLE_INPUT, { ...KNOBS, crowd: 2.5 });
    expect(walk.crowd.people).toHaveLength(3);
  });

  it("has as many people as asked for, and keeps those who stay", () => {
    const walk = begin();
    walk.update(0, IDLE_INPUT, { ...KNOBS, crowd: 10 });
    const first = walk.crowd.people[0];
    walk.update(0, IDLE_INPUT, { ...KNOBS, crowd: 4 });
    expect(walk.crowd.people).toHaveLength(4);
    expect(walk.crowd.people[0]).toBe(first);
  });

  it("walks the same way every time a benchmark starts", () => {
    const k = { ...KNOBS, crowd: 5 };
    const [a, b] = [begin(), begin()];
    run(b, 1, FORWARD, k);
    for (const walk of [a, b]) walk.benchmark(k);
    expect(a.crowd.people.map((p) => p.pose)).toEqual(b.crowd.people.map((p) => p.pose));
    expect(metres(a, b)).toBeLessThan(1e-9);
  });
});
