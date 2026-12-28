import { describe, expect, it } from "vitest";
import { cases } from "./index";
import { views } from "./views";
import { catalogue } from "../shell/catalogue";

describe("catalogue", () => {
  it("lists every world and every starting view once, the view under its own world", () => {
    const worlds = catalogue(cases, views, true).flatMap((s) => s.worlds);
    expect(worlds.map((w) => w.entry.id).sort()).toEqual(cases.map((c) => c.id).sort());
    expect(worlds.flatMap((w) => w.views)).toHaveLength(views.length);
    for (const w of worlds) for (const v of w.views) expect(v.caseId).toBe(w.entry.id);
  });

  it("gives each class one section, even when its worlds are not next to each other", () => {
    const sections = catalogue(cases, views, false);
    expect(sections.map((s) => s.group.title)).toEqual([
      "Curved space",
      "Closed universes",
      "Near light speed",
      "Black holes and stars",
      "Exotic spacetimes",
    ]);
    expect(sections[0].worlds.map((w) => w.entry.id)).toContain("thurston");
  });

  it("shows developer worlds only to developers", () => {
    const ids = (dev: boolean): string[] =>
      catalogue(cases, views, dev).flatMap((s) => s.worlds.map((w) => w.entry.id));
    expect(ids(false)).not.toContain("test");
    expect(ids(true)).toContain("test");
  });
});
