import { describe, expect, it } from "vitest";
import { isco } from "../../bh/kerr";
import { IDLE_INPUT } from "../../shell/case-host";
import { defaultsOf } from "../../shell/knobs";
import { BH_KNOBS, type BhKnobs } from "./knobs";
import { DISC_SAMPLES, UNIFORMS, discRadii, discTemperatures, writeUniforms } from "./scene";
import { flowBrightness, flowOn, jetsAgainstFlow, thinDiscOn } from "./parts";
import { BhSim } from "./sim";

const knobs = (some: Partial<BhKnobs> = {}): BhKnobs => ({ ...defaultsOf(BH_KNOBS), ...some });

describe("black hole: the disc", () => {
  it("can end outside the innermost stable orbit, nearer for a spinning hole", () => {
    expect(discRadii(knobs({ discIn: 1.5 }))[0]).toBeCloseTo(9, 6);
    expect(discRadii(knobs({ discIn: 1.5, spin: 0.9 }))[0]).toBeCloseTo(1.5 * isco(0.9), 6);
  });

  it("stays outside a star, and keeps a width", () => {
    const [rin, rout] = discRadii(knobs({ body: "star", starRadius: 12, discOut: 8 }));
    expect(rin).toBeGreaterThan(12);
    expect(rout).toBeGreaterThan(rin);
  });

  const radii = (k: BhKnobs) => {
    const [rin, rout] = discRadii(k);
    return (i: number) => rin * (rout / rin) ** (i / (DISC_SAMPLES - 1));
  };

  it("is as hot as the knob says at its hottest, and dark below the edge without a pull", () => {
    const k = knobs({ discT: 9000, discPull: 0 });
    const t = discTemperatures(k);
    const at = radii(k);
    t.forEach((v, i) => at(i) < 6 && expect(v).toBe(0));
    expect(Math.max(...t)).toBeGreaterThan(8900);
    expect(Math.max(...t)).toBeLessThanOrEqual(9000.001);
  });

  it("has glowing gas below the edge that joins on without a jump", () => {
    const k = knobs({ discT: 9000 });
    const t = discTemperatures(k);
    const at = radii(k);
    const edge = t.findIndex((_, i) => at(i) > 6);
    expect(t[edge] / t[edge - 1]).toBeCloseTo(1, 1);
    expect(t[edge]).toBeGreaterThan(2000);
    expect(t[edge]).toBeLessThan(9000);
  });

  it("lets gas fall onto a small star, and has none with a thick flow, which only a hole has", () => {
    expect(discRadii(knobs({ body: "star", starRadius: 3 }))[0]).toBeCloseTo(3.01, 6);
    const thick = knobs({ discKind: "thick" });
    expect([flowOn(thick), thinDiscOn(thick)]).toEqual([true, false]);
    const star = knobs({ discKind: "thick", body: "star" });
    expect([flowOn(star), thinDiscOn(star)]).toEqual([false, true]);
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

describe("black hole: a thick flow that is fed faster", () => {
  const fed = (flowFeeding: number) =>
    knobs({ spin: 0.94, discKind: "thick", jets: true, flowFeeding });

  it("really gets brighter, but no brighter than its heat allows", () => {
    const suns = [-7, -6, -5, -4].map((x) => flowBrightness(fed(x)).suns);
    // Where it is see-through, faster than the feeding: more gas in a stronger field.
    expect(suns[1] / suns[0]).toBeGreaterThan(10);
    // Where it is opaque it glows as a black body: hν ≪ kT, so by T_gas / T_Sun times a constant.
    expect(suns[3] / suns[2]).toBeLessThan(3);
    const t = 3e10 * (5 / 1.4) ** 0.84;
    expect(suns[3]).toBeLessThan((t / 26160) * Math.expm1(26160 / 5772));
    expect(flowBrightness(fed(-6)).brighter).toBeCloseTo(1, 9);
  });

  it("has jets that grow with the feeding to the power 1.85", () => {
    const jets = (x: number) => jetsAgainstFlow(fed(x)) * flowBrightness(fed(x)).brighter;
    expect(jets(-6)).toBeCloseTo(1, 9);
    expect(Math.log10(jets(-5))).toBeCloseTo(1.85, 6);
    // Without the thick flow there is nothing to compare them with.
    expect(jetsAgainstFlow({ ...fed(-5), discKind: "thin" })).toBe(1);
  });
});
