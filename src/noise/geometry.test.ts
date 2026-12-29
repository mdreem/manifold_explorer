import { describe, expect, it } from "vitest";
import { seeded } from "../math/random";
import {
  BALL,
  type Noise,
  TILE,
  type Vec3,
  exactly,
  levels,
  look,
  potential,
  tile,
  waves,
} from "./field";
import { type Ray, crossing, step, stepLength, trace, unit } from "./geometry";

const noise = (n: Partial<Noise> = {}): Noise => ({
  strength: 0.01,
  size: 2.5,
  fine: 0,
  pattern: 1,
  ...n,
});
const apart = (a: Vec3, b: Vec3) => Math.hypot(...a.map((x, i) => x - b[i]));
/** Points in a cube from −half to half. */
function points(count: number, half: number): Vec3[] {
  const next = seeded(7);
  const at = () => half * (2 * next() - 1);
  return Array.from({ length: count }, () => [at(), at(), at()]);
}

describe("the noise", () => {
  it("is the sum of its waves at the points of the tile, and close to it between them", () => {
    const all = waves();
    const data = tile();
    for (const [x, y, z] of [
      [0, 0, 0],
      [3, 5, 7],
      [63, 1, 40],
    ]) {
      const exact = exactly(all, [x / TILE, y / TILE, z / TILE]);
      const at = 4 * ((z * TILE + y) * TILE + x);
      exact.forEach((v, c) => expect(data[at + c]).toBeCloseTo(v, 4));
    }
    let [off, whole] = [0, 0];
    for (const u of points(300, 1)) {
      const [found, exact] = [look(u), exactly(all, u)];
      for (let c = 0; c < 4; c++) {
        off += (found[c] - exact[c]) ** 2;
        whole += exact[c] ** 2;
      }
    }
    expect(Math.sqrt(off / whole)).toBeLessThan(0.03);
  });

  it("has the strength that it is said to have, with mean 0", () => {
    const data = tile();
    let [sum, squares] = [0, 0];
    for (let i = 3; i < data.length; i += 4) {
      sum += data[i];
      squares += data[i] ** 2;
    }
    expect(sum / TILE ** 3).toBeCloseTo(0, 6);
    expect(squares / TILE ** 3).toBeCloseTo(1, 5);
  });

  it("changes as its slope says, also where it fades", () => {
    const all = levels(noise({ strength: 1, fine: 0.4 }));
    const waved = waves();
    const read = (u: Vec3) => exactly(waved, u);
    for (const x of points(60, 7)) {
      const { slope } = potential(all, x, read);
      for (let c = 0; c < 3; c++) {
        const beside = [1, -1].map((s) =>
          potential(all, x.map((v, i) => v + (i === c ? s * 1e-4 : 0)) as Vec3, read),
        );
        expect((beside[0].value - beside[1].value) / 2e-4).toBeCloseTo(slope[c], 4);
      }
    }
  });

  it("ends at the ball, and is not there without strength", () => {
    const at: Vec3 = [0, BALL, 0.01];
    expect(potential(levels(noise({ strength: 1 })), at)).toEqual({ value: 0, slope: [0, 0, 0] });
    expect(levels(noise({ strength: 0 }))).toEqual([]);
    expect(levels(noise())).toHaveLength(1);
    expect(levels(noise({ fine: 0.1 }))).toHaveLength(2);
  });
});

describe("light in it", () => {
  const start: Ray = { at: [0, -25, 0], way: unit([0.1, 1, -0.05]) };

  it("goes straight on where there is no noise", () => {
    const { end } = trace(levels(noise({ strength: 0 })), start, 0.5);
    expect(apart(end.way, start.way)).toBeLessThan(1e-12);
    const aside: Ray = { at: [0, -25, 0], way: [1, 0, 0] };
    expect(crossing(aside)).toBeUndefined();
    expect(trace(levels(noise()), aside, 0.5).end).toBe(aside);
  });

  it("is bent by twice what Newton says, as Einstein found, in weak noise", () => {
    const all = levels(noise({ strength: 1e-5 }));
    // The turn is −2 ∫∇Φ ds across the way, along a straight one.
    const [from, to] = crossing(start)!;
    const n = 4000;
    const sum: Vec3 = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const s = from + ((i + 0.5) * (to - from)) / n;
      const { slope } = potential(all, start.at.map((x, c) => x + s * start.way[c]) as Vec3);
      const along = slope.reduce((t, g, c) => t + g * start.way[c], 0);
      slope.forEach((g, c) => (sum[c] -= (2 * (g - along * start.way[c]) * (to - from)) / n));
    }
    const { end } = trace(all, start, 0.05);
    const turn = end.way.map((x, c) => x - start.way[c]) as Vec3;
    expect(apart(turn, sum)).toBeLessThan(2e-3 * Math.hypot(...sum));
    expect(Math.hypot(...sum)).toBeGreaterThan(1e-5);
  });

  it("goes back the way it came", () => {
    const all = levels(noise({ strength: 0.03, fine: 0.2 }));
    const h = 0.1;
    let ray: Ray = { at: [1, -8, 2], way: unit([0.1, 1, 0.2]) };
    const first = ray;
    for (let i = 0; i < 150; i++) ray = step(all, ray, h);
    ray = { at: ray.at, way: ray.way.map((x) => -x) as Vec3 };
    for (let i = 0; i < 150; i++) ray = step(all, ray, h);
    // Exactly so but for the change of the slope's part along the way, which is of higher order.
    expect(apart(ray.at, first.at)).toBeLessThan(0.02);
  });

  it("gets four times as exact with half the steps", () => {
    const all = levels(noise({ strength: 0.01 }));
    const waved = waves();
    const smooth = (h: number, count: number) => {
      let ray: Ray = { at: [0, -5, 0], way: [0, 1, 0] };
      for (let i = 0; i < count; i++) ray = step(all, ray, h, (u) => exactly(waved, u));
      return ray.way;
    };
    const exact = smooth(0.0125, 640);
    const [a, b] = [smooth(0.2, 40), smooth(0.1, 80)].map((w) => apart(w, exact));
    expect(a / b).toBeGreaterThan(3.3);
    expect(a / b).toBeLessThan(5);
  });

  it("takes shorter steps in stronger, finer and smaller noise", () => {
    const usual = stepLength(noise(), 0.1);
    for (const n of [{ strength: 0.1 }, { fine: 0.3 }, { size: 1 }])
      expect(stepLength(noise(n), 0.1)).toBeLessThan(usual);
  });
});
