import { describe, expect, it } from "vitest";
import type { Tour } from "./case";
import { readingTime, TourRun } from "./tour-run";

const tour: Tour = {
  id: "t",
  title: "T",
  blurb: "",
  caseId: "c",
  steps: [
    { caption: "Short.", seconds: 1, move: [0, 0, 1] },
    { caption: "Fly on.", until: "antipode", move: [0, 0, 1], seconds: 30 },
    { caption: "Morph.", knobs: { rho: 0.7, scene: "b" }, tween: 2 },
    { caption: "The end." },
  ],
};

const run = (values: Record<string, number | string> = { rho: 0.3, scene: "a" }) =>
  new TourRun(tour, (k) => values[k]);

function advance(r: TourRun, seconds: number, dt = 0.1) {
  let last;
  for (let t = 0; t < seconds - 1e-9; t += dt) last = r.tick(dt);
  return last!;
}

describe("TourRun", () => {
  it("keeps a step on screen for its reading time, driving only for its seconds", () => {
    const r = run();
    r.enter(0);
    expect(advance(r, 0.5).autopilot.move).toEqual([0, 0, 1]);
    const after = advance(r, 1);
    expect(after.autopilot.move).toEqual([0, 0, 0]);
    expect(after.done).toBe(false);
    expect(advance(r, readingTime("Short.")).done).toBe(true);
  });

  it("drives until the milestone, then ends the step", () => {
    const r = run();
    r.enter(1);
    expect(advance(r, 10).done).toBe(false);
    r.observe(["home"]);
    expect(r.tick(0.1).autopilot.move).toEqual([0, 0, 1]);
    r.observe(["antipode"]);
    const t = r.tick(0.1);
    expect(t.autopilot.move).toEqual([0, 0, 0]);
    expect(t.done).toBe(true);
    expect(r.progress).toBe(1);
  });

  it("changes all knobs at once in a step that cuts to another place", () => {
    const cut = { caption: "Cut.", at: "p1_1", knobs: { rho: 0.7, scene: "b" } };
    const r = new TourRun({ ...tour, steps: [cut] }, () => 0.3);
    expect(r.enter(0)).toEqual({ rho: 0.7, scene: "b" });
    expect(r.tick(0.1).knobs).toBeUndefined();
  });

  it("glides numeric knobs and sets the others at once", () => {
    const r = run();
    expect(r.enter(2)).toEqual({ scene: "b" });
    const mid = advance(r, 1).knobs!;
    expect(mid.rho).toBeCloseTo(0.5, 5);
    let last = mid.rho;
    for (let i = 0; i < 15; i++) last = r.tick(0.1).knobs?.rho ?? last;
    expect(last).toBeCloseTo(0.7, 5);
  });

  it("finishes a glide that Next cuts short, unless the step is left backwards", () => {
    const r = run();
    r.enter(2);
    advance(r, 0.5);
    expect(r.enter(3)).toEqual({ rho: 0.7 });
    r.enter(2);
    advance(r, 0.5);
    r.dropGlides();
    expect(r.enter(1)).toEqual({});
  });

  it("turns by the same angle however slow the frames are", () => {
    const turn = { caption: "Turn.", seconds: 1, look: [0.5, 0, 0] as const };
    for (const frame of [1 / 60, 0.1, 0.3]) {
      const r = new TourRun({ ...tour, steps: [turn] }, () => undefined);
      r.enter(0);
      let yaw = 0;
      for (let t = 0; t < 3; t += frame) yaw += r.tick(frame).autopilot.look[0];
      expect(yaw).toBeCloseTo(0.5, 9);
    }
  });

  it("waits for an answer to a question, however long it takes", () => {
    const steps = [{ caption: "Which?", ask: ["This", "That"] }, { caption: "The end." }];
    const r = new TourRun({ ...tour, steps }, () => undefined);
    r.enter(0);
    expect(advance(r, 90).done).toBe(false);
  });

  it("never ends the last step by itself", () => {
    const r = run();
    r.enter(3);
    expect(advance(r, 60).done).toBe(false);
  });

  it("paces captions in real time even when frames are slow", () => {
    const r = run();
    r.enter(3 - 1);
    // 1 s frames, of which the simulation only takes 0.1 s.
    let done = false;
    for (let i = 0; i < Math.ceil(readingTime("Morph.")) + 1 && !done; i++)
      done = r.tick(0.1, 1).done;
    expect(done).toBe(true);
  });
});
