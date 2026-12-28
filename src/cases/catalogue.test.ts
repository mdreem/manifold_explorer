import { describe, expect, it } from "vitest";
import { cases } from "./index";
import { views } from "./views";
import { catalogue } from "../shell/catalogue";

describe("catalogue", () => {
  it("lists every world and every starting view once, the view under its own world", () => {
    const worlds = catalogue(cases, views, true).flatMap((s) => s.parts.flatMap((p) => p.worlds));
    expect(worlds.map((w) => w.entry.id).sort()).toEqual(cases.map((c) => c.id).sort());
    expect(worlds.flatMap((w) => w.views)).toHaveLength(views.length);
    for (const w of worlds) for (const v of w.views) expect(v.caseId).toBe(w.entry.id);
  });

  it("gives each class and subclass one place, even when its worlds are not next to each other", () => {
    const sections = catalogue(cases, views, false);
    expect(sections.map((s) => s.group.title)).toEqual([
      "Curved space",
      "Closed universes",
      "Near light speed",
      "Black holes and stars",
      "Exotic spacetimes",
    ]);
    const gravity = sections[3].parts.map((p) => [
      p.subclass?.title,
      ...p.worlds.map((w) => w.entry.id),
    ]);
    expect(gravity).toEqual([
      ["One on its own", "black-hole", "neutron-star"],
      ["Two together", "two-black-holes", "waves"],
    ]);
  });

  it("puts every world of a class with subclasses under one of them", () => {
    for (const { group, parts } of catalogue(cases, views, true)) {
      const named = parts.filter((p) => p.subclass).length;
      expect([0, parts.length], group.title).toContain(named);
    }
  });

  it("shows developer worlds only to developers", () => {
    const ids = (dev: boolean): string[] =>
      catalogue(cases, views, dev).flatMap((s) =>
        s.parts.flatMap((p) => p.worlds.map((w) => w.entry.id)),
      );
    expect(ids(false)).not.toContain("test");
    expect(ids(true)).toContain("test");
  });
});
