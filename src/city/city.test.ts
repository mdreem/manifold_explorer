import { describe, expect, it } from "vitest";
import type { V3 } from "../relativity/worldline";
import { CORNERS, ROWS, buildingMeshes } from "./building";
import { planBlock } from "./plan";
import { KERB, PITCH } from "./street";
import { carsInSight, lightState, roundTheBlock, walkersOf } from "./traffic";
import { VEHICLES } from "./vehicle";
import { EYE as EYE_HEIGHT, keepOut } from "./walk";

const EYE: V3 = [30, 1.6, 20];

describe("city plan", () => {
  it("is the same block whenever you come back", () => {
    expect(planBlock(7, -3, 8)).toEqual(planBlock(7, -3, 8));
    expect(planBlock(7, -3, 8)).not.toEqual(planBlock(-3, 7, 8));
  });

  it("builds every style in two levels of detail, the far one much simpler", () => {
    for (const s of [...ROWS, ...CORNERS]) {
      const [near, far] = buildingMeshes(s).map((m) => m.indices.length / 3);
      expect(near).toBeGreaterThan(1500);
      expect(far).toBeLessThan(near / 2);
    }
  });
});

describe("city traffic", () => {
  const driven = 1234.5;

  it("shows cars and walkers where they are now if light needs no time", () => {
    const cars = carsInSight(EYE, driven, 0.6, 0.7, 200, false);
    expect(cars.length).toBeGreaterThan(5);
    for (const c of cars) expect(c.seen).toEqual(c.now);
    // How far they have walked no longer depends on where you are.
    const [here, there] = [EYE, [90, 1.6, -40] as const].map((eye) =>
      walkersOf([0, 0], 5, eye, 20, 0.1, false),
    );
    expect(here).toEqual(there);
  });

  it("shows each car where it was when its light left", () => {
    const cars = carsInSight(EYE, driven, 0.6, 0.7, 200);
    expect(cars.length).toBeGreaterThan(20);
    for (const c of cars) {
      const ago = Math.hypot(...c.seen.map((x, i) => x - EYE[i]));
      c.seen.forEach((x, i) => expect(x).toBeCloseTo(c.now[i] - c.velocity[i] * ago, 6));
    }
  });

  it("misses no car within reach, however fast they are", () => {
    for (const beta of [0, 0.25, 0.95])
      for (const delay of [true, false]) {
        const wide = carsInSight(EYE, driven, beta, 1, 500, delay);
        const near = wide.filter((c) => Math.hypot(...c.seen.map((x, i) => x - EYE[i])) <= 200);
        const places = (cars: typeof wide) => cars.map((c) => c.now.join()).sort();
        expect(near.length).toBeGreaterThan(20);
        expect(places(carsInSight(EYE, driven, beta, 1, 200, delay))).toEqual(places(near));
      }
  });

  it("never lets two cars run into each other, on any street or crossing", () => {
    const length = Object.values(VEHICLES).map((v) => v.stations[v.stations.length - 1].z);
    for (let t = 0; t < PITCH; t += 0.5) {
      const cars = carsInSight([0, 0, 0], t, 0, 1, 90);
      cars.forEach((a, n) => {
        for (const b of cars.slice(n + 1)) {
          const half = (c: typeof a): [number, number] =>
            c.turn % 2 === 0 ? [1.25, length[c.style]] : [length[c.style], 1.25];
          const [ha, hb] = [half(a), half(b)];
          const apart =
            Math.abs(a.now[0] - b.now[0]) > ha[0] + hb[0] - 0.4 ||
            Math.abs(a.now[2] - b.now[2]) > ha[1] + hb[1] - 0.4;
          expect(apart).toBe(true);
        }
      });
    }
  });

  it("shows green to every car that enters a crossing, and never to both streets", () => {
    for (let t = 0; t < 2 * PITCH; t += 0.25) {
      const [x, z] = [lightState("x", t), lightState("z", t)];
      expect(x === "red" || z === "red").toBe(true);
      for (const c of carsInSight([0, 0, 0], t, 0, 1, 90)) {
        const along = c.turn % 2 === 0 ? 2 : 0;
        const toCrossing = ((c.now[along] / PITCH + 1000) % 1) * PITCH - PITCH / 2;
        if (Math.abs(toCrossing) < PITCH / 2 - KERB) expect(along === 0 ? x : z).not.toBe("red");
      }
    }
  });

  it("leads walkers round the block on the pavement, facing where they go", () => {
    for (let s = 0; s < 220; s += 0.7) {
      const [a, b] = [roundTheBlock(s, 24), roundTheBlock(s + 1e-4, 24)];
      const step = [(b.at[0] - a.at[0]) / 1e-4, (b.at[1] - a.at[1]) / 1e-4];
      expect(step[0]).toBeCloseTo(Math.cos(a.heading), 2);
      expect(step[1]).toBeCloseTo(-Math.sin(a.heading), 2);
      expect(Math.max(...a.at.map(Math.abs))).toBeLessThanOrEqual(24.001);
    }
    for (const w of walkersOf([0, 0], 5, EYE, 100, 0.05)) {
      const reach = Math.max(Math.abs(w.seen[0]), Math.abs(w.seen[2]));
      expect(reach).toBeLessThan(KERB);
      expect(reach).toBeGreaterThan(20);
    }
  });
});

describe("walking", () => {
  it("leaves you alone in the street and pushes you out of the houses to the nearest side", () => {
    expect(keepOut([32, EYE_HEIGHT, 53])).toEqual([32, EYE_HEIGHT, 53]);
    for (const at of [
      [20, EYE_HEIGHT, 3],
      [-4, EYE_HEIGHT, -21],
      [70, EYE_HEIGHT, 131],
    ] as V3[]) {
      const out = keepOut(at);
      expect(keepOut(out)).toEqual(out);
      expect(out[1]).toBe(EYE_HEIGHT);
    }
  });
});
