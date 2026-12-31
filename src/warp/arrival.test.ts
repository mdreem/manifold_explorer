import { describe, expect, it } from "vitest";
import { type Stop, firstSight, placeAt, sightsOf, speedAt, traceArrival } from "./arrival";
import { type Bubble, type Vec3, trace } from "./geometry";

const stop: Stop = { v: 2, brake: 12 };
const bubble: Bubble = { v: 2, radius: 2, sigma: 2 };
/** Beside the ship that waits, counted from where the bubble stops. */
const eye: Vec3 = [12, -5, 2.6];

/** What the eye sees at time t in a direction that lies `angle` off the track, in the plane of both. */
function look(t: number, angle: number, scale = 0.2) {
  const out = Math.hypot(eye[1], eye[2]);
  const side = -Math.sin(angle) / out;
  const at: Vec3 = [eye[0] - placeAt(stop, t), eye[1], eye[2]];
  const q: Vec3 = [-Math.cos(angle), side * eye[1], side * eye[2]];
  return traceArrival(bubble, stop, t, at, q, { scale, maxSteps: 2000 });
}
const angles = Array.from({ length: 300 }, (_, i) => -0.1 + (0.7 * i) / 300);
/** Rays that meet the ship, and the greatest shift to blue of all rays. */
function survey(t: number) {
  const rays = angles.map((a) => look(t, a));
  const met = rays.filter((r) => Math.min(...r.path!.map((p) => Math.hypot(...p))) < 0.4);
  const bluest = Math.max(...rays.map((r) => (r.out ? 1 / Math.hypot(...r.end.q) : 0)));
  return { met: met.length, bluest };
}

describe("the course", () => {
  it("has the speed that it says, and ends at rest", () => {
    for (let t = -20; t < 3; t += 0.37) {
      const h = 1e-4;
      const pace = (placeAt(stop, t + h) - placeAt(stop, t - h)) / (2 * h);
      expect(pace).toBeCloseTo(speedAt(stop, t), 6);
    }
    expect(placeAt(stop, 5)).toBeCloseTo(0);
    expect(placeAt(stop, -12)).toBeCloseTo(-12);
  });
});

describe("light around a bubble that stops", () => {
  it("is that of constant speed until it brakes", () => {
    const at: Vec3 = [-3, -5, 0.5];
    for (const q of [
      [0.6, 0.8, 0],
      [0.2, 0.9, -0.3],
      [-0.5, 0.8, 0.1],
    ] as Vec3[]) {
      const eternal = trace(bubble, at, q);
      const now = traceArrival(bubble, stop, -12, at, q);
      expect(now.out).toBe(eternal.out);
      if (eternal.out) now.end.q.forEach((x, i) => expect(x).toBeCloseTo(eternal.end.q[i], 5));
    }
  });

  it("goes straight once the last of the bubble's light has passed", () => {
    // Sideways, away from the track, nothing of the past is in the way either.
    const { out, end } = look(25, -Math.PI / 2);
    expect(out).toBe(true);
    expect(Math.hypot(...end.q)).toBeCloseTo(1, 6);
  });

  it("comes as a blue flash when the ship comes into sight, and then calms down", () => {
    const first = firstSight(stop, bubble.radius, eye, 45);
    // It stopped long before it is seen.
    expect(first).toBeGreaterThan(5);
    expect(survey(first - 1)).toMatchObject({ met: 0 });
    expect(survey(first - 1).bluest).toBeLessThan(1.3);
    // It is short, so look often.
    const moments = Array.from({ length: 15 }, (_, i) => first - 0.7 + 0.05 * i);
    const flash = Math.max(...moments.map((t) => survey(t).bluest));
    expect(flash).toBeGreaterThan(5);
    const later = survey(first + 2);
    expect(later.met).toBeGreaterThan(5);
    expect(later.bluest).toBeLessThan(1.5);
  });
});

describe("sights of the bubble", () => {
  it("show nothing, then the ship that comes to rest and an old image that goes back", () => {
    const first = firstSight(stop, bubble.radius, eye, 45);
    const at = (t: number) => sightsOf(stop, bubble.radius, eye, t);
    expect(at(first - 0.2)).toEqual({});
    const [a, b] = [at(first + 3), at(first + 5)];
    expect(b.ship!.x).toBeGreaterThan(a.ship!.x);
    expect(b.ship!.v).toBeLessThan(a.ship!.v);
    expect(b.old!.x).toBeLessThan(a.old!.x - 2);
    expect(at(30).ship).toMatchObject({ v: 0 });
  });

  it("are one when it comes slower than light", () => {
    const slow = { v: 0.8, brake: 12 };
    const { ship, old } = sightsOf(slow, 2, eye, 0);
    expect(ship!.v).toBeGreaterThan(0);
    expect(old).toBeUndefined();
  });
});
