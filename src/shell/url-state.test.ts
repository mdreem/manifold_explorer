import { describe, expect, it } from "vitest";
import type { KnobDef } from "./case";
import { decodeKnobs, decodeNumbers, encodeHash, encodeNumbers, readHash } from "./url-state";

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

describe("poses in links", () => {
  it("round-trip numbers to six significant digits", () => {
    const xs = [0.123456789, -1, 0, 1e-9, 12345.678];
    const back = decodeNumbers(encodeNumbers(xs), xs.length)!;
    back.forEach((x, i) =>
      expect(Math.abs(x - xs[i])).toBeLessThanOrEqual(1e-5 * Math.abs(xs[i]) + 1e-12),
    );
  });
  it("reject the wrong count or junk", () => {
    expect(decodeNumbers("1,2", 3)).toBeUndefined();
    expect(decodeNumbers("1,x,3", 3)).toBeUndefined();
  });
  it("write shell state after the knobs", () => {
    const h = encodeHash("demo", defs, { r: 3, fog: true, scene: "a", c: "#000000" }, { map: "1" });
    expect(h).toBe("#case=demo&r=3&map=1");
  });
});
