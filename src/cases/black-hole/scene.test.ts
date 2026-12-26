import { describe, expect, it } from "vitest";
import { isco } from "../../bh/kerr";
import { IDLE_INPUT } from "../../shell/case-host";
import { defaultsOf } from "../../shell/knobs";
import { BH_KNOBS, type BhKnobs } from "./knobs";
import { UNIFORMS, discRadii, discTemperatures, writeUniforms } from "./scene";
import { BhSim } from "./sim";

const knobs = (some: Partial<BhKnobs> = {}): BhKnobs => ({ ...defaultsOf(BH_KNOBS), ...some });

describe("black hole: the disc", () => {
  it("reaches in to the innermost stable orbit, nearer for a spinning hole", () => {
    expect(discRadii(knobs())[0]).toBeCloseTo(6, 6);
    expect(discRadii(knobs({ spin: 0.9 }))[0]).toBeCloseTo(isco(0.9), 6);
  });

  it("stays outside a star, and keeps a width", () => {
    const [rin, rout] = discRadii(knobs({ body: "star", starRadius: 12, discOut: 8 }));
    expect(rin).toBeGreaterThan(12);
    expect(rout).toBeGreaterThan(rin);
  });

  it("is as hot as the knob says at its hottest, and cold at the inner edge", () => {
    const t = discTemperatures(knobs({ discT: 9000 }));
    expect(t[0]).toBeLessThan(1);
    expect(Math.max(...t)).toBeGreaterThan(8900);
    expect(Math.max(...t)).toBeLessThanOrEqual(9000.001);
  });
});

describe("black hole: the shader's uniforms", () => {
  const uniforms = (some: Partial<BhKnobs> = {}): number[] => {
    const sim = new BhSim();
    sim.update(0, IDLE_INPUT, knobs(some));
    const d = new Float32Array(UNIFORMS);
    writeUniforms(d, sim, 200, 100);
    return [...d];
  };

  it("are finite, and hold the place of the ship and the spin", () => {
    const d = uniforms({ spin: 0.5 });
    expect(d.every(Number.isFinite)).toBe(true);
    expect(Math.hypot(d[0], d[1], d[2])).toBeCloseTo(30, 4);
    expect(d[3]).toBeCloseTo(0.5, 6);
  });

  it("give a star no spin, but a surface", () => {
    const d = uniforms({ spin: 0.5, body: "star", starRadius: 4 });
    expect(d[3]).toBe(0);
    expect(d[29]).toBe(4);
  });

  it("boost the camera but not the ship", () => {
    const [still, moving] = [uniforms(), uniforms({ beta: 0.8 })];
    expect(moving.slice(4, 8)).not.toEqual(still.slice(4, 8));
    expect(moving.slice(40, 44)).toEqual(still.slice(40, 44));
  });
});
