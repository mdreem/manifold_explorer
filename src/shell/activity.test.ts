import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type Activity, ActivityMachine, type Happening, type Transition } from "./activity";

const ALL: readonly Activity[] = ["exploring", "drifting", "touring", "benchmark"];
const HAPPENINGS: readonly Happening[] = [
  ...(["firstVisit", "touch", "takeOver", "move", "open", "opened"] as const),
  ...(["tour", "finish", "benchmark"] as const),
];

function after(...happenings: readonly Happening[]) {
  const steps: Transition[] = [];
  const machine = new ActivityMachine((t) => steps.push(t));
  for (const h of happenings) machine.happened(h);
  return { now: ALL.filter((a) => machine.is(a)), steps };
}

describe("ActivityMachine", () => {
  it("starts with the viewer in control", () => {
    expect(after().now).toEqual(["exploring"]);
  });

  it("drifts from the first visit to the first touch, and never again", () => {
    expect(after("firstVisit").now).toEqual(["drifting"]);
    expect(after("firstVisit", "opened").now).toEqual(["drifting"]);
    expect(after("firstVisit", "touch").now).toEqual(["exploring"]);
  });

  it("goes on with a tour while the viewer only touches things", () => {
    expect(after("tour", "touch", "opened").now).toEqual(["touring"]);
  });

  it("tells how a tour ended", () => {
    for (const by of ["takeOver", "open", "finish"] as const)
      expect(after("tour", by).steps.at(-1)).toEqual({ from: "touring", to: "exploring", by });
  });

  it("keeps the benchmark view until the viewer moves or another world is there", () => {
    expect(after("benchmark", "touch", "open", "takeOver").now).toEqual(["benchmark"]);
    expect(after("benchmark", "move").now).toEqual(["exploring"]);
    expect(after("benchmark", "opened").now).toEqual(["exploring"]);
  });

  it("is always in one activity, and leaves the one that it was in", () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom(...HAPPENINGS)), (happenings) => {
        const { now, steps } = after(...happenings);
        expect(now).toHaveLength(1);
        let at: Activity = "exploring";
        for (const s of steps) {
          expect(s.from).toBe(at);
          expect(s.to).not.toBe(at);
          at = s.to;
        }
        expect(now).toEqual([at]);
      }),
    );
  });
});
