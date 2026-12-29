import { describe, expect, it } from "vitest";
import { keyTargetKind } from "./input";

describe("keyTargetKind", () => {
  it("leaves text fields alone", () => {
    expect(keyTargetKind({ tag: "input", inPanel: true }, "KeyW")).toBe("ui");
    expect(keyTargetKind({ tag: "div", editable: true }, "KeyW")).toBe("ui");
  });
  it("takes letters from a focused dropdown or button but leaves them the arrows and Space", () => {
    expect(keyTargetKind({ tag: "select" }, "KeyW")).toBe("steal");
    expect(keyTargetKind({ tag: "button", inPanel: true }, "KeyA")).toBe("steal");
    expect(keyTargetKind({ tag: "select" }, "ArrowDown")).toBe("ui");
    expect(keyTargetKind({ tag: "button" }, "Space")).toBe("ui");
  });
  it("sends keys on the page body to the view", () => {
    expect(keyTargetKind({ tag: "body" }, "Space")).toBe("view");
    expect(keyTargetKind(null, "KeyW")).toBe("view");
  });
  it("leaves the gallery and About card their own keys", () => {
    expect(keyTargetKind({ tag: "button", inOverlay: true }, "KeyW")).toBe("ui");
    expect(keyTargetKind({ tag: "div", inOverlay: true }, "Enter")).toBe("ui");
  });
  it("hears the keys that open and close dialogs also from inside one", () => {
    for (const code of ["KeyG", "KeyI", "KeyH"])
      expect(keyTargetKind({ tag: "button", inOverlay: true }, code)).toBe("view");
  });
  it("leaves Shift to a focused control (Shift+Tab)", () => {
    expect(keyTargetKind({ tag: "button", inPanel: true }, "ShiftLeft")).toBe("ui");
  });
});
