import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  type Bubble,
  type Vec3,
  hiddenCone,
  imagesOf,
  placeAbreast,
  outrunRadius,
  profile,
  radiusAt,
  shift,
  trace,
} from "./geometry";

const DEG = Math.PI / 180;
/** The bubble of all figures in Müller & Weiskopf 2011 that show someone outside. */
const paper: Bubble = { v: 2, radius: 2, sigma: 1 };

const bubbles = fc.record({
  v: fc.double({ min: 0, max: 10, noNaN: true }),
  radius: fc.double({ min: 1, max: 4, noNaN: true }),
  sigma: fc.double({ min: 1, max: 6, noNaN: true }),
});
const angles = fc.double({ min: 0.01, max: Math.PI - 0.01, noNaN: true });

const towards = (angle: number): Vec3 => [Math.cos(angle), Math.sin(angle), 0];
const cosOf = (q: Vec3) => q[0] / Math.hypot(...q);

describe("the shape of the bubble", () => {
  it("is Alcubierre's", () => {
    fc.assert(
      fc.property(bubbles, fc.double({ min: 0, max: 8, noNaN: true }), (b, r) => {
        const { radius: R, sigma: s } = b;
        const written = (Math.tanh(s * (r + R)) - Math.tanh(s * (r - R))) / (2 * Math.tanh(s * R));
        const { f, rest, slope } = profile(b, r);
        expect(f).toBeCloseTo(written, 12);
        expect(f + rest).toBeCloseTo(1, 12);
        const h = 1e-5;
        const rise = (profile(b, r + h).f - profile(b, Math.abs(r - h)).f) / (2 * h);
        if (r > h) expect(slope).toBeCloseTo(rise, 6);
      }),
    );
  });

  it("has the radius where f takes a value", () => {
    for (const f of [0.05, 0.5, 0.95]) expect(profile(paper, radiusAt(paper, f)).f).toBeCloseTo(f);
    expect(outrunRadius({ ...paper, v: 1 })).toBe(Infinity);
    expect(2 * profile(paper, outrunRadius(paper)).rest).toBeCloseTo(1);
  });
});

describe("light", () => {
  it("keeps E, so that its colour follows from both ends alone", () => {
    fc.assert(
      fc.property(bubbles, angles, fc.double({ min: 0, max: 6, noNaN: true }), (b, angle, x) => {
        const at: Vec3 = [x, 0.4, 0];
        const ray = trace(b, at, towards(angle), { scale: 0.02, maxSteps: 40000 });
        const r = Math.hypot(...at);
        // Close to E = 0 the formula is 0/0.
        const start = 1 + b.v * profile(b, r).rest * Math.cos(angle);
        if (!ray.out || Math.abs(start) < 0.05) return;
        const g = 1 / Math.hypot(...ray.end.q);
        expect(g / shift(b, r, Math.cos(angle), cosOf(ray.end.q))).toBeCloseTo(1, 3);
      }),
      { numRuns: 60, seed: 1994 },
    );
  });

  it("gains 1 + v from straight ahead and loses v from behind, as Clark et al. found", () => {
    for (const v of [0.3, 0.9, 2, 5]) {
      const ahead = trace({ ...paper, v }, [0, 0, 0], [1, 0, 0]);
      expect(1 / Math.hypot(...ahead.end.q)).toBeCloseTo(1 + v, 3);
    }
    const behind = trace({ ...paper, v: 0.6 }, [0, 0, 0], [-1, 0, 0]);
    expect(1 / Math.hypot(...behind.end.q)).toBeCloseTo(0.4, 3);
    // Above light speed it never arrives.
    expect(trace(paper, [0, 0, 0], [-1, 0, 0]).out).toBe(false);
  });

  it("from exactly sideways keeps its direction and colour at any speed", () => {
    fc.assert(
      fc.property(bubbles, (b) => {
        const { end } = trace(b, [0, 0, 0], [0, 1, 0]);
        expect(end.q).toEqual([0, 1, 0]);
      }),
    );
  });

  it("bunches up ahead", () => {
    for (const v of [0.5, 2, 9])
      for (const deg of [20, 45, 70]) {
        const star = Math.acos(cosOf(trace({ ...paper, v }, [0, 0, 0], towards(deg * DEG)).end.q));
        expect(star).toBeGreaterThan(deg * DEG);
      }
  });

  it("reaches the ship from everywhere but the hidden cone behind", () => {
    for (const v of [1.2, 2, 9]) {
      let furthest = 0;
      for (let deg = 91; deg < 179.95; deg += 0.5) {
        const { end } = trace({ ...paper, v }, [0, 0, 0], towards(deg * DEG));
        furthest = Math.max(furthest, Math.acos(cosOf(end.q)));
      }
      const edge = Math.PI - hiddenCone(v);
      expect(furthest).toBeLessThan(edge + 1e-4);
      expect(furthest).toBeGreaterThan(edge - 0.03);
    }
    expect(hiddenCone(2)).toBeCloseTo(60 * DEG);
    expect(hiddenCone(0.9)).toBe(0);
  });
});

describe("images of the bubble", () => {
  const at = (x: number): Vec3 => [x, -8, 0];

  /** For rays in the plane of the flight: where the bubble was when each left it, and how close it came to the middle. */
  const fan = (b: Bubble, from: Vec3) =>
    Array.from({ length: 641 }, (_, i) => {
      const angle = (i / 4 - 80) * DEG;
      const q: Vec3 = [Math.sin(angle), Math.cos(angle), 0];
      const { path, times } = trace(b, from, q, { scale: 0.2, keepPath: true });
      const r = path!.map((p) => Math.hypot(...p));
      const nearest = Math.min(...r);
      return { nearest, x: -b.v * times![r.findIndex((d) => d <= Math.max(b.radius, nearest))] };
    });
  const closest = (rays: ReturnType<typeof fan>) =>
    rays.reduce((p, q) => (q.nearest < p.nearest ? q : p));

  it.each([
    [0.5, 3],
    [0.9, -8],
    [2, -14],
    [2, -24],
    [2, -34],
    [5, -50],
  ])("show the ship at %s c where the ray that meets it comes from, seen from %s", (v, x) => {
    const b = { v, radius: 2, sigma: 2 };
    const met = closest(fan(b, at(x)));
    expect(met.nearest).toBeLessThan(0.2);
    expect(Math.abs(imagesOf(b, at(x)).ship! - met.x)).toBeLessThan(b.radius);
  });

  it("go apart after a pass faster than light, the old one without the ship", () => {
    const b = { v: 2, radius: 2, sigma: 2 };
    expect(imagesOf(b, at(0))).toEqual({});
    expect(imagesOf(b, at(-8))).toEqual({});
    const now = imagesOf(b, at(-24));
    const later = imagesOf(b, at(-28));
    // On the track: the bubble has moved by 4 in the meantime.
    expect(later.ship! + 4).toBeGreaterThan(now.ship! + 1);
    expect(later.old! + 4).toBeLessThan(now.old! - 1);
    // Rays from around the old image stay in the front wall or outside it.
    const old = closest(fan(b, at(-24)).filter((p) => p.x < (now.ship! + now.old!) / 2));
    expect(old.nearest).toBeGreaterThan(1.5);
    expect(Math.abs(old.x - now.old!)).toBeLessThan(2 * b.radius);
  });

  it("are one up to light speed", () => {
    expect(imagesOf({ v: 0.9, radius: 2, sigma: 2 }, at(-20)).old).toBeUndefined();
  });

  it("are straight sideways from the place abreast", () => {
    const b = { v: 3, radius: 2, sigma: 2 };
    const x = placeAbreast(b, 10);
    expect(Math.abs(imagesOf(b, [x, -10, 0]).ship! - x)).toBeLessThan(1);
  });
});

describe("someone at rest beside the track, against Müller & Weiskopf 2011", () => {
  /**
   * What someone at x = 0, y = −4 sees at time t at an angle from the flight. The bubble passed x = 0 at
   * t = 0. Places are those along the track; the sky is a sphere of radius 200, as in the paper.
   */
  function see(t: number, deg: number) {
    const b = paper;
    const ray = trace(b, [-b.v * t, -4, 0], towards(deg * DEG), { scale: 0.05, keepPath: true });
    const d = ray.end.q.map((x) => x / Math.hypot(...ray.end.q));
    const [x, y] = [ray.end.at[0] + b.v * (t - ray.time), ray.end.at[1]];
    const half = x * d[0] + y * d[1];
    const s = -half + Math.sqrt(half * half - (x * x + y * y - 200 * 200));
    return { ...ray, sky: Math.atan2(y + s * d[1], x + s * d[0]) / DEG };
  }

  it.each([
    [3, 102.8],
    [6, 153.6],
    [9, 164.8],
  ])("puts the horizon at t = %d at %d degrees (section 3.3)", (t, expected) => {
    // There the sky jumps from one side of the hidden cone to the other.
    let [low, high] = [expected - 1, expected + 1];
    expect(see(t, low).sky).toBeGreaterThan(0);
    expect(see(t, high).sky).toBeLessThan(0);
    while (high - low > 0.01) {
      const mid = (low + high) / 2;
      if (see(t, mid).sky > 0) low = mid;
      else high = mid;
    }
    expect(Math.abs(low - expected)).toBeLessThan(0.15);
  });

  it("shows one point of the sky three times at t = 9 (figure 15)", () => {
    const found: number[] = [];
    let last = see(9, 0.01).sky;
    for (let deg = 0.06; deg < 90; deg += 0.05) {
      const { sky } = see(9, deg);
      if ((last - 50) * (sky - 50) < 0) found.push(deg - 0.025);
      last = sky;
    }
    expect(found).toHaveLength(3);
    [10.82, 30.83, 67.85].forEach((x, i) => expect(Math.abs(found[i] - x)).toBeLessThan(0.05));
  });

  it("shows a ball at y = 3 three times at t = 6 (figure 14c)", () => {
    const b = paper;
    const middle: number[] = [];
    let from: number | undefined;
    for (let deg = 5; deg < 120; deg += 0.1) {
      const y = trace(b, [-b.v * 6, -4, 0], towards(deg * DEG), { scale: 0.05, keepPath: true });
      // Where the ray was along the track, piece by piece.
      let hit = false;
      const place = (p: Vec3, s: number) => [p[0] + b.v * (6 - s), p[1]];
      const path = y.path!;
      let before = place(path[0], 0);
      for (let i = 1; i < path.length && !hit; i++) {
        const now = place(path[i], y.times![i]);
        const [dx, dy] = [now[0] - before[0], now[1] - before[1]];
        const s = Math.min(
          1,
          Math.max(0, (-before[0] * dx + (3 - before[1]) * dy) / (dx * dx + dy * dy)),
        );
        hit = Math.hypot(before[0] + s * dx, before[1] + s * dy - 3) < 0.5;
        before = now;
      }
      if (hit) from ??= deg;
      else if (from !== undefined) {
        middle.push((from + deg) / 2);
        from = undefined;
      }
    }
    expect(middle).toHaveLength(3);
    [28.8, 45, 83.2].forEach((x, i) => expect(Math.abs(middle[i] - x)).toBeLessThan(0.7));
  });
});
