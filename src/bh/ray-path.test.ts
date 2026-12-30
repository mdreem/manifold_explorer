import { describe, expect, it } from "vitest";
import { horizon, isco, lower, metric, sliceVelocity, staticVelocity, tetrad } from "./kerr";
import { toMino, traceMino } from "./mino";
import { rayPath } from "./ray-path";

type Vec3 = [number, number, number];

/** The way back from a camera at rest at `at` that looks at the centre, turned by these angles. */
function backwards(a: number, at: Vec3, yaw: number, pitch: number): number[] {
  const l = Math.hypot(...at);
  const back = at.map((x) => x / l);
  const across = Math.hypot(back[0], back[1]);
  const right = [-back[1] / across, back[0] / across, 0];
  const up = [-back[2] * right[1], back[2] * right[0], across];
  const [e0, e1, e2, e3] = tetrad(a, [0, ...at], staticVelocity(a, ...at), [right, up, back]);
  const d = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
  return [0, 1, 2, 3].map((i) => d[0] * e1[i] + d[1] * e2[i] + d[2] * e3[i] - e0[i]);
}
const hole = (a: number) => ({ a, star: 0, bending: true });

describe("rays on the black hole's map", () => {
  it("end where the Mino-time tracer says", () => {
    let compared = 0;
    for (const a of [0, 0.6, 0.95])
      for (const at of [
        [20, 0, 6],
        [5, 3, 1],
        [3, 0, 2],
      ] as Vec3[])
        // prettier-ignore
        for (let yaw = -3; yaw <= 3; yaw += 0.37)
          for (const pitch of [-0.8, -0.13, 0.21]) {
            const k = backwards(a, at, yaw, pitch);
            const disc = [isco(a), 15] as const;
            const { end } = rayPath({ ...hole(a), disc }, at, k, 40);
            const mino = toMino(
              a,
              at,
              Array.from(lower(metric(a, ...at), k)),
            );
            const { kind } = traceMino(mino, {
              ...{ hAngle: 0.05, hRadial: 0.05, rhoMin: 0.01 },
              disc: [...disc],
            });
            compared++;
            expect([a, at, yaw, pitch, end]).toEqual([a, at, yaw, pitch, kind]);
          }
    expect(compared).toBeGreaterThan(400);
  });

  it("are dark inside the shadow: b = √27 M", () => {
    const r = 30;
    const edge = Math.asin((Math.sqrt(27) * Math.sqrt(1 - 2 / r)) / r);
    const endAt = (angle: number) =>
      rayPath(hole(0), [r, 0, 0], backwards(0, [r, 0, 0], angle, 0), 50).end;
    expect(endAt(0.98 * edge)).toBe("hole");
    expect(endAt(1.02 * edge)).toBe("sky");
  });

  it("show the sky as a window if you look away from the hole at 2.3 M", () => {
    // sin θ = √27 √(1 − 2/r) / r: half of the escape cone.
    const at: Vec3 = [2.3, 0, 0];
    const half = Math.asin((Math.sqrt(27) * Math.sqrt(1 - 2 / 2.3)) / 2.3);
    const endAt = (angle: number) =>
      rayPath(hole(0), at, backwards(0, at, Math.PI - angle, 0), 50).end;
    expect((360 / Math.PI) * half).toBeCloseTo(109.4, 0);
    expect(endAt(0)).toBe("sky");
    expect(endAt(0.98 * half)).toBe("sky");
    expect(endAt(1.02 * half)).toBe("hole");
  });

  it("are straight without bending", () => {
    const at: Vec3 = [20, 0, 0];
    const still = { ...hole(0), bending: false };
    const { points, end } = rayPath(still, at, [-1, -1, 0.05, 0], 30);
    expect(end).toBe("hole");
    points.forEach(([x, y]) => expect(y).toBeCloseTo(0.05 * (20 - x), 9));
    expect(rayPath(still, at, [-1, -1, 0.11, 0], 30).end).toBe("sky");
  });

  it("end on a star and stay finite inside the horizon", () => {
    const at: Vec3 = [20, 0, 0];
    expect(rayPath({ ...hole(0), star: 4 }, at, backwards(0, at, 0.05, 0), 30).end).toBe("star");
    // Someone at 1.6 M who falls straight in, at rest in the time slices.
    const inside: Vec3 = [0.8 * horizon(0), 0, 0];
    const axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]; // prettier-ignore
    const [e, out, beside] = tetrad(0, [0, ...inside], sliceVelocity(0, ...inside), axes);
    const ends = [0, 1, 2, 3, 4, 5].map((n) => {
      const k = [0, 1, 2, 3].map((i) => Math.cos(n) * out[i] + Math.sin(n) * beside[i] - e[i]);
      const ray = rayPath(hole(0), inside, k, 30);
      expect(ray.points.flat().every(Number.isFinite)).toBe(true);
      return ray.end;
    });
    expect(ends[0]).toBe("sky");
    expect(ends[3]).toBe("hole");
  });
});
