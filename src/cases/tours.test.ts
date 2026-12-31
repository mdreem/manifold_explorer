import { describe, expect, it } from "vitest";
import { IDLE_INPUT } from "../shell/case-host";
import { decodeKnobsWithPresets, decodePose } from "../shell/url-state";
import { cases } from "./index";
import { tours } from "./tours";
import { views } from "./views";

describe("tours and starting views", () => {
  it("only name worlds and knobs that exist, with valid values", async () => {
    const links = [
      ...tours.map((t) => ({ caseId: t.caseId, params: t.params ?? {}, steps: t.steps })),
      ...views.map((h) => ({ caseId: h.caseId, params: h.params, steps: [] })),
    ];
    for (const l of links) {
      const entry = cases.find((c) => c.id === l.caseId);
      expect(entry, l.caseId).toBeDefined();
      const c = await entry!.create();
      const keys = new Set(c.knobs.map((k) => k.key));
      for (const [k, v] of Object.entries(l.params)) {
        // The shell's own: whether the map is open.
        if (k === "map") continue;
        if (k === "at") {
          // Written for the current layout, so the world will not refuse it.
          expect(decodePose(v, c.poseVersion ?? 0), `${l.caseId}.at`).toBeDefined();
          continue;
        }
        expect(keys.has(k), `${l.caseId}.${k}`).toBe(true);
        const def = c.knobs.find((d) => d.key === k)!;
        if (def.kind === "select") expect(Object.values(def.options)).toContain(v);
        if (def.kind === "number") {
          expect(Number(v), k).toBeGreaterThanOrEqual(def.min);
          expect(Number(v), k).toBeLessThanOrEqual(def.max);
        }
      }
      const at = l.params.at;
      if (at !== undefined) {
        const values = decodeKnobsWithPresets(new URLSearchParams(l.params), c.knobs);
        c.update(0, IDLE_INPUT, values);
        expect(c.setPose!(decodePose(at, c.poseVersion!)!), `${l.caseId}.at`).toBe(true);
      }
      for (const s of l.steps) {
        for (const [k, v] of Object.entries(s.knobs ?? {})) {
          const def = c.knobs.find((d) => d.key === k)!;
          if (def.kind === "select") expect(Object.values(def.options), k).toContain(v);
          if (def.kind === "number") expect(v, k).toBe(Math.min(def.max, Math.max(def.min, +v)));
        }
        for (const k of Object.keys(s.knobs ?? {}))
          expect(keys.has(k), `${l.caseId}.${k}`).toBe(true);
        if (s.seconds !== undefined) expect(s.seconds).toBeGreaterThan(0);
        // A step that waits for a milestone names one the world reports.
        if (s.until)
          expect(
            entry!.challenges?.map((x) => x.id),
            s.until,
          ).toContain(s.until);
        // Without a milestone, the autopilot must stop on its own.
        if (s.move && !s.until) expect(s.seconds, s.caption).toBeGreaterThan(0);
      }
    }
  });

  it("have a picture each, and a title that is unique in its world", () => {
    const pictures = Object.keys(import.meta.glob("../../public/thumbs/*.jpg"));
    for (const v of [...cases.map((c) => ({ ...c, caseId: c.id })).filter((c) => !c.dev), ...tours])
      expect(pictures, v.title).toContain(
        `../../public/thumbs/${("thumb" in v && v.thumb) || v.caseId}.jpg`,
      );
    for (const v of views)
      expect(pictures, v.title).toContain(`../../public/thumbs/${v.thumb ?? v.caseId}.jpg`);
    const names = views.map((v) => `${v.caseId}/${v.title}`);
    expect(new Set(names).size).toBe(names.length);
  });
});
