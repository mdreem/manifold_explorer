import { describe, expect, it } from "vitest";
import type { Trigger } from "./bindings";
import { arbitrate, type Drivers } from "./arbitrate";
import type { InputFrame } from "./input";

const frame = (o: Partial<InputFrame> = {}): InputFrame => ({
  move: [0, 0, 0],
  look: [0, 0, 0],
  boost: false,
  actions: new Set<Trigger>(),
  pointerLocked: false,
  ...o,
});
const none: Drivers = { modal: undefined, tour: undefined, attract: undefined };
const tour = () => ({ move: [0, 0, 1] as const, look: [0.1, 0, 0] as const, boost: true });

describe("arbitrate", () => {
  it("passes the viewer's input through when nothing else drives", () => {
    const user = frame({ move: [1, 0, 0] });
    const a = arbitrate(user, none, 0.1);
    expect(a.frame).toBe(user);
    expect(a.userMoved).toBe(true);
  });
  it("freezes the world and keeps only G while the gallery is open", () => {
    const a = arbitrate(
      frame({ move: [1, 0, 0], actions: new Set<Trigger>(["reset", "gallery"]) }),
      { ...none, modal: "gallery" },
      0.1,
    );
    expect(a.frame.move).toEqual([0, 0, 0]);
    expect([...a.frame.actions]).toEqual(["gallery"]);
    expect(a.userMoved).toBe(false);
  });
  it("lets moves through the About card (they close it) but not world keys", () => {
    const a = arbitrate(
      frame({ move: [0, 0, 1], actions: new Set<Trigger>(["reset", "about"]) }),
      { ...none, modal: "about" },
      0.1,
    );
    expect(a.userMoved).toBe(true);
    expect([...a.frame.actions]).toEqual(["about"]);
  });
  it("lets the tour fly while the viewer looks around", () => {
    const a = arbitrate(frame({ look: [0, 0.2, 0] }), { ...none, tour }, 0.1);
    expect(a.stopTour).toBe(false);
    expect(a.frame.move).toEqual([0, 0, 1]);
    expect(a.frame.look).toEqual([0.1, 0.2, 0]);
  });
  it("pauses the tour behind a dialog, but not the drift of a first visit", () => {
    for (const modal of ["gallery", "about"] as const) {
      let ticks = 0;
      const counted = () => (ticks++, tour());
      const a = arbitrate(frame(), { ...none, modal, tour: counted }, 0.1);
      expect([ticks, a.stopTour, ...a.frame.move]).toEqual([0, false, 0, 0, 0]);
      const drift = arbitrate(frame(), { ...none, modal, attract: { walk: false } }, 0.1);
      expect(drift.frame.move[2]).toBeGreaterThan(0);
    }
  });
  it("hands over when the viewer moves or presses R", () => {
    expect(arbitrate(frame({ move: [0, 0, 1] }), { ...none, tour }, 0.1).stopTour).toBe(true);
    const r = arbitrate(frame({ actions: new Set<Trigger>(["reset"]) }), { ...none, tour }, 0.1);
    expect(r.stopTour).toBe(true);
    expect(r.frame.move).toEqual([0, 0, 0]);
  });
  it("drifts in attract mode until the viewer does anything", () => {
    const d: Drivers = { ...none, attract: { walk: false } };
    expect(arbitrate(frame(), d, 0.1).frame.move[2]).toBeGreaterThan(0);
    const a = arbitrate(frame({ look: [0.01, 0, 0] }), d, 0.1);
    expect(a.stopAttract).toBe(true);
    expect(a.frame.move).toEqual([0, 0, 0]);
  });
});
