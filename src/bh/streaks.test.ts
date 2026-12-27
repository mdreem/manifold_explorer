import { describe, expect, it } from "vitest";
import { seeded } from "../math/random";
import { horizon, isco } from "./kerr";
import { plungeVelocity } from "./plunge";
import { STREAK_REPEAT, carried, streakExcess, streakField, streakTilt, takeover } from "./streaks";

const AROUND = 42;
const SIZE = (2 * Math.PI) / AROUND;
/** Random places in the disc: ln r, angle, time. */
const places = (n: number): [number, number, number][] => {
  const random = seeded(7);
  return Array.from({ length: n }, () => [
    Math.log(6) + random(),
    2 * Math.PI * random(),
    STREAK_REPEAT * random(),
  ]);
};
const mean = (xs: number[]) => xs.reduce((t, x) => t + x, 0) / xs.length;

describe("streaks in the thin disc", () => {
  const some = places(60000);
  const field = some.map(([x, y, t]) => streakField(0, AROUND, Math.exp(x), y, t));

  it("have mean 0 and variance 1", () => {
    expect(mean(field)).toBeCloseTo(0, 1);
    const variance = mean(field.map((f) => f * f));
    expect(Math.abs(variance - 1)).toBeLessThan(0.02);
  });

  it("leave the disc's heat as it is", () => {
    for (const contrast of [0.1, 0.15, 0.3, 0.5]) {
      const s = 4 * Math.LN10 * contrast;
      const heat = mean(field.map((f) => Math.exp(s * f))) / Math.exp(streakExcess(s));
      expect(Math.abs(heat - 1)).toBeLessThan(0.1);
    }
  });

  it("trail behind the rotation at 15° to 20°, as in simulations", () => {
    // How alike the field is this far away in some direction: most along the streaks.
    const alike = (degrees: number) => {
      const [along, out] = [Math.cos, Math.sin].map(
        (f) => 0.7 * SIZE * f((degrees * Math.PI) / 180),
      );
      return mean(
        some.map(
          ([x, y, t], i) => field[i] * streakField(0, AROUND, Math.exp(x + out), y + along, t),
        ),
      );
    };
    // Further out lies further back.
    const trailing = alike(-17);
    expect(trailing).toBeGreaterThan(0.6);
    for (const other of [0, -40, 17, 90]) expect(alike(other)).toBeLessThan(0.7 * trailing);
    // A single clump on average over its life, weighted with the square of its strength.
    const { tilt, ratio } = streakTilt(0.3);
    expect((tilt * 180) / Math.PI).toBeCloseTo(17.6, 1);
    expect(ratio).toBeCloseTo(9.9, 1);
  });

  it("go with the gas and are gone after an orbit", () => {
    const orbit = 2 * Math.PI * 8 ** 1.5;
    const later = (share: number) =>
      mean(
        some.slice(0, 20000).map(([, y, t]) => {
          const [now, then] = [0, share].map((s) =>
            streakField(0, AROUND, 8, y + 2 * Math.PI * s, t + orbit * s),
          );
          return now * then;
        }),
      );
    expect(later(0.05)).toBeGreaterThan(0.85);
    expect(later(0.5)).toBeLessThan(0.4);
    expect(later(1.05)).toBeCloseTo(0, 1);
  });

  it("repeat without a seam, round the disc and in time", () => {
    const f = streakField(0.5, AROUND, 7, 1, 3);
    expect(streakField(0.5, AROUND, 7, 1 + 2 * Math.PI, 3)).toBeCloseTo(f, 6);
    expect(streakField(0.5, AROUND, 7, 1, 3 + STREAK_REPEAT)).toBeCloseTo(f, 6);
  });

  it("are carried along by the falling gas", () => {
    for (const a of [0, 0.5, 0.94]) {
      const from = takeover(a);
      expect(from).toBeLessThan(isco(a));
      expect(from).toBeGreaterThan(horizon(a));
      // The gas's path in small steps of time.
      let [r, angle, time] = [from, 0, 0];
      while (r > horizon(a) * 0.9) {
        const [t, ur] = plungeVelocity(a, r);
        const half = plungeVelocity(a, r + (0.5 * 0.01 * ur) / t);
        r += (0.01 * half[1]) / half[0];
        angle += (0.01 * half[2]) / half[0];
        time += 0.01;
      }
      const [inside, disc] = carried(a, [r, from + 1]);
      expect(inside.r).toBe(from);
      expect(inside.time).toBeCloseTo(time, 2);
      expect(inside.angle).toBeCloseTo(angle, 2);
      expect(disc).toEqual({ r: from + 1, time: 0, angle: 0 });
    }
  });
});
