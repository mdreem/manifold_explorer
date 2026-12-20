import { describe, expect, it } from "vitest";
import { cases, highlights } from "./index";
import { tours } from "./tours";

describe("tours and gallery highlights", () => {
  it("only name worlds and knobs that exist, with valid values", async () => {
    const links = [
      ...tours.map((t) => ({ caseId: t.caseId, params: t.params ?? {}, steps: t.steps })),
      ...highlights.map((h) => ({ caseId: h.caseId, params: h.params, steps: [] })),
    ];
    for (const l of links) {
      const entry = cases.find((c) => c.id === l.caseId);
      expect(entry, l.caseId).toBeDefined();
      const c = await entry!.create();
      const keys = new Set(c.knobs.map((k) => k.key));
      for (const [k, v] of Object.entries(l.params)) {
        expect(keys.has(k), `${l.caseId}.${k}`).toBe(true);
        const def = c.knobs.find((d) => d.key === k)!;
        if (def.kind === "select") expect(Object.values(def.options)).toContain(v);
      }
      for (const s of l.steps) {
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
});
