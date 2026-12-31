import { describe, expect, it } from "vitest";
import { lorentzFactor } from "../math/boost";
import { passerBy } from "../relativity/observer";
import type { V3 } from "../relativity/worldline";
import type { SpeedReadout } from "../shell/case";
import { cityReadout, lightSpeedReadout, travelReadout } from "./speed-readout";

const row = (r: SpeedReadout, label: string) => r.rows.find(([l]) => l === label)?.[1];
const STILL: V3 = [0, 0, 0];
const FORWARD: V3 = [0, 0, -1];

describe("speed box: worlds where moving has no light-speed effects", () => {
  it("shows only your speed without a boost", () => {
    expect(travelReadout(1.4, { beta: 0 })).toEqual({
      title: "You move at",
      value: "1.4 m/s",
      rows: [],
    });
  });

  it("lists a boost beside your speed and does not add it", () => {
    const r = travelReadout(3, { beta: 0.6, boostDir: "view", doppler: true });
    expect(r.value).toBe("3.0 m/s");
    expect(row(r, "View boost")).toBe("0.60 c");
    expect(row(r, "Time dilation γ")).toBe("1.25");
    expect(row(r, "Light where you look")).toBe("×2.00 (bluer)");
  });

  it("knows the boost's direction", () => {
    const ahead = (k: object) =>
      row(travelReadout(0, { boostDir: "view", ...k }), "Light where you look");
    expect(ahead({ beta: -0.6 })).toBe("×0.50 (redder)");
    // Sideways, light seen from straight ahead is shifted by 1/γ alone.
    expect(ahead({ beta: 0.6, boostDir: "right" })).toBe("×0.80 (redder)");
    expect(ahead({ beta: 0.6, doppler: false })).toBeUndefined();
  });
});

describe("speed box: worlds where your motion is real motion", () => {
  it("tells someone standing still that only the view moves", () => {
    const r = cityReadout(STILL, [0, 0, -0.2], 0.2, 40, { doppler: true, aberration: true });
    expect(r.title).toBe("The view moves at");
    expect(r.value).toBe("0.20 c");
    expect(row(r, "You")).toBe("standing still");
    expect(row(r, "View boost")).toBe("0.20 c");
    expect(row(r, "Light where you look")).toBe("×1.22 (bluer)");
  });

  it("shows the relativistic sum, not the plain one", () => {
    const own: V3 = [0, 0, -0.5];
    const r = cityReadout(own, passerBy(own, FORWARD, 0.5).velocity, 0.5, 40, {
      doppler: true,
      aberration: true,
    });
    expect(r.value).toBe("0.80 c");
    expect(row(r, "You")).toBe("0.50 c · 20.0 m/s");
  });

  it("is about you alone without a boost", () => {
    const r = cityReadout([0, 0, -0.35], [0, 0, -0.35], 0, 40, {
      doppler: false,
      aberration: true,
    });
    expect(r.title).toBe("You move at");
    expect(r.value).toBe("0.35 c");
    expect(row(r, "In metres")).toBe("14.0 m/s");
    expect(row(r, "Light where you look")).toBeUndefined();
  });

  it("never reaches light speed", () => {
    const r = lightSpeedReadout({ gamma: lorentzFactor(0.99999), own: "", boost: 0.5 });
    expect(r.value).toMatch(/^0\.9999/);
    expect(row(r, "Time dilation γ")).toBe("224");
  });
});
