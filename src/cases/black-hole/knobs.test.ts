import { describe, expect, it } from "vitest";
import type { KnobDef } from "../../shell/case";
import { defaultsOf } from "../../shell/knobs";
import { BH_KNOBS } from "./knobs";

const knob = (key: string): KnobDef => {
  const def = BH_KNOBS.find((d) => d.key === key);
  if (!def) throw new Error(`no knob ${key}`);
  return def;
};
const values = defaultsOf(BH_KNOBS);

describe("black hole knobs", () => {
  it("name the speed slider after what the keys do", () => {
    const { naming } = knob("speed");
    expect(naming?.({ ...values, motion: "hover" }).label).toBe("Movement speed");
    expect(naming?.({ ...values, motion: "fall" }).label).toBe("Thrust");
  });

  it("offer the speed of time only when something moves by itself", () => {
    const { visible } = knob("timeScale");
    const still = { ...values, motion: "hover", discStreaks: false, jets: false };
    expect(visible?.(still)).toBe(false);
    expect(visible?.({ ...still, discStreaks: true })).toBe(true);
    expect(visible?.({ ...still, motion: "fall" })).toBe(true);
  });
});
