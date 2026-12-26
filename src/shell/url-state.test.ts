import { describe, expect, it } from "vitest";
import type { KnobDef } from "./case";
import {
  decodeKnobs,
  decodeKnobsWithPresets,
  decodeNumbers,
  parseNumber,
  decodePose,
  encodeHash,
  encodeNumbers,
  encodePose,
  hashFor,
  readHash,
} from "./url-state";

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

describe("pose tags", () => {
  it("round-trips a tagged pose and refuses other versions", () => {
    const t = encodePose(3, "1_-2.5_3");
    expect(decodePose(t, 3)).toBe("1_-2.5_3");
    expect(decodePose(t, 2)).toBeUndefined();
  });
  it("reads untagged poses from older links as version 1", () => {
    expect(decodePose("1_2_3", 1)).toBe("1_2_3");
    expect(decodePose("1_2_3", 2)).toBeUndefined();
  });
});

describe("hashFor", () => {
  const defs: KnobDef[] = [
    {
      kind: "select",
      key: "scene",
      label: "Scene",
      options: { A: "a", B: "b" },
      default: "a",
      presets: { b: { R: 7 } },
    },
    { kind: "number", key: "R", label: "R", min: 1, max: 20, default: 10 },
  ];
  it("writes map only when it differs from the case's default, and the pose last", () => {
    const h = hashFor({
      caseId: "c",
      defs,
      values: { scene: "b", R: 10 },
      mapOn: true,
      mapOnStart: false,
      pose: encodePose(1, "1_2"),
    });
    expect(h).toBe("#case=c&scene=b&map=1&at=p1_1_2");
    const p = readHash(h);
    expect(decodeKnobs(p, defs)).toEqual({ scene: "b", R: 10 });
    expect(decodePose(p.get("at")!, 1)).toBe("1_2");
  });
  it("nests the second world of a comparison as its own hash", () => {
    const second = hashFor({
      caseId: "d",
      defs,
      values: { scene: "b", R: 3 },
      mapOn: false,
      mapOnStart: false,
      pose: encodePose(2, "4_5"),
    });
    const h = hashFor({
      caseId: "c",
      defs,
      values: { scene: "a", R: 10 },
      mapOn: false,
      mapOnStart: false,
      vs: second.slice(1),
    });
    const inner = readHash(readHash(h).get("vs")!);
    expect(inner.get("case")).toBe("d");
    expect(decodeKnobs(inner, defs)).toEqual({ scene: "b", R: 3 });
    expect(decodePose(inner.get("at")!, 2)).toBe("4_5");
  });
  it("applies a link's presets, then its own values", () => {
    expect(decodeKnobsWithPresets(new URLSearchParams("scene=b"), defs)).toEqual({
      scene: "b",
      R: 7,
    });
    expect(decodeKnobsWithPresets(new URLSearchParams("scene=b&R=3"), defs)).toEqual({
      scene: "b",
      R: 3,
    });
  });
});

describe("numbers from a link", () => {
  it("reads what a link writes", () => {
    for (const x of [0, 12, -0.5, 1e-7, -3.25e21, 0.1 + 0.2])
      expect(parseNumber(String(x))).toBe(x);
    expect(parseNumber("+2")).toBe(2);
    expect(parseNumber(".5")).toBe(0.5);
    expect(parseNumber("5.")).toBe(5);
  });

  it("does not read a missing or foreign value as a number", () => {
    for (const raw of ["", " ", "0x10", "1e", "1e999", "Infinity", "NaN", "1 2", "12px", "--1"])
      expect(parseNumber(raw)).toBeUndefined();
  });

  it("keeps a knob's default when its value is empty", () => {
    expect(decodeKnobs(readHash("#r="), defs).r).toBe(2);
    expect(decodeKnobs(readHash("#r=0x5"), defs).r).toBe(2);
    expect(decodeKnobs(readHash("#r=5"), defs).r).toBe(5);
  });

  it("refuses a pose with a gap in it", () => {
    expect(decodeNumbers("", 1)).toBeUndefined();
    expect(decodeNumbers("1__2", 3)).toBeUndefined();
    expect(decodeNumbers("1_0x10_2", 3)).toBeUndefined();
    expect(decodeNumbers("1_-2.5_3e-4", 3)).toEqual([1, -2.5, 3e-4]);
  });
});
