import { describe, expect, it } from "vitest";
import type { KnobDef } from "./case";
import { decodeKnobs, encodeHash, readHash } from "./url-state";

const defs: KnobDef[] = [
  { kind: "number", key: "r", label: "R", min: 1, max: 10, default: 2 },
  { kind: "boolean", key: "fog", label: "Fog", default: true },
  { kind: "select", key: "scene", label: "Scene", options: { A: "a", B: "b" }, default: "a" },
  { kind: "color", key: "c", label: "Colour", default: "#000000" },
  { kind: "button", key: "go", label: "Go" },
];

describe("url state", () => {
  it("round-trips values and omits defaults", () => {
    const values = { r: 3.5, fog: false, scene: "b", c: "#ff0000" };
    const hash = encodeHash("demo", defs, values);
    expect(hash).toBe("#case=demo&r=3.5&fog=0&scene=b&c=%23ff0000");
    const params = readHash(hash);
    expect(params.get("case")).toBe("demo");
    expect(decodeKnobs(params, defs)).toEqual(values);
    expect(encodeHash("demo", defs, { r: 2, fog: true, scene: "a", c: "#000000" })).toBe(
      "#case=demo",
    );
  });

  it("clamps numbers and rejects invalid values", () => {
    const v = decodeKnobs(readHash("#r=99&fog=yes&scene=zzz&c=red"), defs);
    expect(v).toEqual({ r: 10, fog: true, scene: "a", c: "#000000" });
  });
});
