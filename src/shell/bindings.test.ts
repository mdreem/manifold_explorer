import { describe, expect, it } from "vitest";
import { BINDINGS, TRIGGERS, actionsFor, capsFor, keyLabel } from "./bindings";

describe("input action map", () => {
  it("labels physical keys without a layout map", () => {
    expect(keyLabel("KeyW")).toBe("W");
    expect(keyLabel("ShiftLeft")).toBe("Shift");
    expect(keyLabel("ArrowUp")).toBe("↑");
  });
  it("finds every action on a shared key", () => {
    expect(actionsFor("Space")).toEqual(["up"]);
    expect(actionsFor("KeyM")).toEqual(["map"]);
    expect(actionsFor("KeyZ")).toEqual([]);
  });
  it("shows Shift once for both Shift keys", () => {
    expect(capsFor(["boost"])).toEqual(["Shift"]);
    expect(capsFor(["forward", "left", "back", "right"])).toEqual(["W", "A", "S", "D"]);
  });
  it("binds no key to two one-shot actions", () => {
    const codes = TRIGGERS.flatMap((t) => BINDINGS[t] as readonly string[]);
    expect(new Set(codes).size).toBe(codes.length);
  });
});
