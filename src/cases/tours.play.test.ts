import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type Case, type KnobValues, type Tour, isPosable, isResettable } from "../shell/case";
import { IDLE_INPUT } from "../shell/case-host";
import { TourRun } from "../shell/tour-run";
import { decodeKnobsWithPresets, decodePose } from "../shell/url-state";
import { cases } from "./index";
import { tours } from "./tours";

const FRAME = 1 / 30;
/** No step takes longer than this (s), or something in it never comes. */
const PATIENCE = 60;

/** How a step went: whether what it waits for happened, and what the world said meanwhile. */
interface Played {
  readonly caption: string;
  readonly arrived: boolean;
  readonly news: readonly string[];
}

/** Plays a tour as the shell does, without a picture. */
async function play(tour: Tour): Promise<Played[]> {
  const world: Case = await cases.find((c) => c.id === tour.caseId)!.create();
  const values: KnobValues = decodeKnobsWithPresets(
    new URLSearchParams(tour.params ?? {}),
    world.knobs,
  );
  world.update(0, IDLE_INPUT, values);
  if (isResettable(world)) world.reset();
  const run = new TourRun(tour, (key) => values[key]);
  return tour.steps.map((step, i) => {
    Object.assign(values, run.enter(i));
    if (step.at !== undefined && isPosable(world)) {
      world.update(0, IDLE_INPUT, values);
      expect(world.setPose(decodePose(step.at, world.poseVersion)!), step.caption).toBe(true);
    }
    world.achieved?.();
    world.events?.();
    let arrived = false;
    const news: string[] = [];
    for (let t = 0, done = false; !done && t < PATIENCE; t += FRAME) {
      const now = run.tick(FRAME);
      Object.assign(values, now.knobs);
      world.update(FRAME, { ...IDLE_INPUT, ...now.autopilot }, values);
      const reached = world.achieved?.() ?? [];
      run.observe(reached);
      arrived ||= step.until !== undefined && reached.includes(step.until);
      news.push(...(world.events?.() ?? []));
      // Somebody answers a question after a while.
      const answered = step.ask !== undefined && t > 5;
      done = now.done || answered || (run.isLast && t > 10);
    }
    return { caption: step.caption, arrived, news };
  });
}

/** The address that GitHub gives a heading. */
const slug = (heading: string): string =>
  heading
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s/g, "-");

describe("every tour", () => {
  it.each(tours.map((t) => [t.id, t] as const))("%s gets where its captions say", async (_, t) => {
    const steps = await play(t);
    steps.forEach((s, i) => {
      if (t.steps[i].until) expect(s.arrived, `step ${i + 1}: ${s.caption}`).toBe(true);
      // A world that throws you back to its start would contradict the caption.
      expect(s.news.filter((n) => n.includes("Back to the start"))).toEqual([]);
    });
  });

  it("points to pages and headings that exist", () => {
    for (const { doc } of tours.flatMap((t) => t.steps.flatMap((s) => s.more ?? []))) {
      if (!doc) continue;
      const [page, heading] = doc.split("#");
      const file = new URL(`../../docs/${page}`, import.meta.url);
      expect(existsSync(file), doc).toBe(true);
      const headings = [...readFileSync(file, "utf8").matchAll(/^#+ (.*)$/gm)].map((m) => m[1]);
      if (heading) expect(headings.map(slug), doc).toContain(heading);
    }
  });
});
