import { describe, expect, it } from "vitest";
import { IDLE_INPUT } from "../../shell/case-host";
import type { InputFrame } from "../../shell/input";
import { dot3 } from "../../shell/motion";
import { wrap } from "../../thurston/geometry";
import { UNIFORMS, writeUniforms } from "./scene";
import { ThurstonSim, ballOf } from "./sim";

const FORWARD: InputFrame = { ...IDLE_INPUT, move: [0.3, 0.2, 1], boost: true };

describe("flying in Nil and Sol", () => {
  for (const geom of ["nil", "sol"] as const)
    it(`${geom}: stays in the box and crosses its walls, with axes at right angles`, () => {
      const sim = new ThurstonSim();
      const k = { ...sim.k, geom, cell: 1.5, speed: 3 };
      const seen: string[] = [];
      for (let i = 0; i < 180; i++) {
        sim.update(1 / 60, FORWARD, k);
        seen.push(...sim.achieved());
        expect(wrap(sim.lattice, sim.position).word.every((n) => n === 0)).toBe(true);
      }
      expect(seen.filter((x) => x === "cell").length).toBeGreaterThan(3);
      expect(seen.filter((x) => x === "sol")).toHaveLength(geom === "sol" ? 1 : 0);
      sim.axes.forEach((a, i) =>
        sim.axes.forEach((b, j) => expect(dot3(a, b)).toBeCloseTo(i === j ? 1 : 0, 12)),
      );
    });

  it("keeps the ball inside a box that is lower than the ball asked for", () => {
    const { k } = new ThurstonSim();
    expect(ballOf(k)).toBe(k.ball);
    for (const geom of ["nil", "sol"] as const) {
      const small = { ...k, geom, cell: 0.8, ball: 0.5 };
      const sim = new ThurstonSim();
      sim.update(0, IDLE_INPUT, small);
      expect(ballOf(small)).toBeLessThan(sim.lattice.height / 2);
      expect(ballOf(small)).toBeLessThan(small.cell / 2);
    }
  });

  it("starts at the ball that the first knobs describe, and afresh in another box only", () => {
    const sim = new ThurstonSim();
    const k = { ...sim.k, ball: 0.4 };
    sim.update(0, IDLE_INPUT, k);
    expect(sim.position[2]).toBeCloseTo(0.16, 12);
    const start = sim.getPose();
    sim.update(0.2, FORWARD, k);
    const pose = sim.position;
    sim.update(0, IDLE_INPUT, { ...k, ball: 0.1, fog: 0.5 });
    expect(sim.position).toEqual(pose);
    sim.update(0, IDLE_INPUT, { ...k, geom: "sol" });
    expect(sim.getPose()).toBe(start);
    expect(sim.lattice.g).toBe("sol");
  });

  it("comes back from a link, and refuses one without directions", () => {
    const sim = new ThurstonSim();
    sim.update(0.2, { ...FORWARD, look: [0.3, 0.1, 0.2] }, sim.k);
    const other = new ThurstonSim();
    other.update(0, IDLE_INPUT, other.k);
    expect(other.setPose(sim.getPose())).toBe(true);
    sim.position.forEach((x, i) => expect(other.position[i]).toBeCloseTo(x, 4));
    expect(other.setPose(new Array(12).fill(0).join("_"))).toBe(false);
  });

  it("gives the shader a finite number in every place", () => {
    const data = new Float32Array(UNIFORMS).fill(NaN);
    writeUniforms(data, new ThurstonSim(), 640, 360);
    expect(data.every(Number.isFinite)).toBe(true);
    expect(data[17] / data[16]).toBeCloseTo(640 / 360, 5);
  });
});
