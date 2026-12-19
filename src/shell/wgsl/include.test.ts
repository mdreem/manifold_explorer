import { describe, expect, it } from "vitest";
import { resolveIncludes } from "./include";

describe("resolveIncludes", () => {
  const lib = { a: "fn a() {}", b: '#include "a"\nfn b() { a(); }' };

  it("splices nested snippets once each", () => {
    const out = resolveIncludes('#include "b"\n#include "a"\nfn main() {}', lib);
    expect(out.match(/fn a\(\)/g)).toHaveLength(1);
    expect(out.indexOf("fn a()")).toBeLessThan(out.indexOf("fn b()"));
    expect(out).toContain("fn main() {}");
  });

  it("reports unknown snippets and cycles", () => {
    expect(() => resolveIncludes('#include "nope"', lib)).toThrow(/Unknown/);
    expect(() => resolveIncludes('#include "x"', { x: '#include "y"', y: '#include "x"' })).toThrow(
      /cycle/,
    );
  });
});
