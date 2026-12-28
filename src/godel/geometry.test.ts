import { describe, expect, it } from "vitest";
import {
  type Event,
  type Flat,
  carried,
  carryEvent,
  distance,
  eventSeenFrom,
  lightFrom,
  roundTrip,
  seenFrom,
} from "./geometry";
import { momentAt, planTrip, visibleParts } from "./trip";

const R = 10;
type Vec4 = [number, number, number, number];

/** ds² of a small step from (t, x, y, z), from the metric as the paper prints it (eq. 1). */
function interval(at: Vec4, d: Vec4): number {
  const [, x, y] = at;
  const r2 = x * x + y * y;
  const r = Math.sqrt(r2);
  const dr = (x * d[1] + y * d[2]) / r;
  const turn = (x * d[2] - y * d[1]) / r2;
  const X = r2 / (R * R);
  // 2 g_tφ = 2 r² / (√2 a), with a = R / 2.
  const cross = ((2 * r2 * Math.SQRT2) / R) * d[0] * turn;
  return -(d[0] ** 2) - cross + (dr * dr) / (1 + X) + r2 * (1 - X) * turn ** 2 + d[3] ** 2;
}

/** A light ray followed back by integrating the geodesic equation of that metric, in steps of `h`. */
function integrate(d: [number, number, number], length: number, h: number): Vec4 {
  // Hamilton's equations for H = ½ g^μν p_μ p_ν, with all derivatives taken numerically.
  const H = ([, x, y]: number[], p: number[]): number => {
    const r2 = x * x + y * y;
    const X = r2 / (R * R);
    // p_φ' of the space part, after taking out p_t A_φ, in Cartesian components.
    const k = Math.SQRT2 / R;
    const [px, py] = [p[1] + k * y * p[0], p[2] - k * x * p[0]];
    const radial = x * px + y * py;
    const around = x * py - y * px;
    // dr²/(1+X) → (1+X) p_r²; r²(1+X)dφ² → p_φ²/(r²(1+X)), written without dividing by r.
    const flat = px * px + py * py;
    const extra = (radial * radial) / (R * R) - (around * around) / (R * R) / (1 + X);
    return 0.5 * (-p[0] * p[0] + flat + extra + p[3] * p[3]);
  };
  const rate = (s: number[]): number[] => {
    const [x, p] = [s.slice(0, 4), s.slice(4)];
    const e = 1e-5;
    const diff = (f: (v: number) => number): number => (f(e) - f(-e)) / (2 * e);
    const bump = (v: number[], i: number, by: number): number[] =>
      v.map((c, j) => (i === j ? c + by : c));
    return [
      ...[0, 1, 2, 3].map((i) => diff((by) => H(x, bump(p, i, by)))),
      ...[0, 1, 2, 3].map((i) => -diff((by) => H(bump(x, i, by), p))),
    ];
  };
  // Back in time: p_t > 0 makes dt < 0.
  let s = [0, 0, 0, 0, 1, ...d];
  const steps = Math.round(length / h);
  const go = (a: number[], k: number[], f: number): number[] => a.map((v, i) => v + f * k[i]);
  for (let n = 0; n < steps; n++) {
    const k1 = rate(s);
    const k2 = rate(go(s, k1, h / 2));
    const k3 = rate(go(s, k2, h / 2));
    const k4 = rate(go(s, k3, h));
    s = s.map((v, i) => v + (h / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
  }
  return s.slice(0, 4) as Vec4;
}

const unit = (d: [number, number, number]): [number, number, number] =>
  d.map((x) => x / Math.hypot(...d)) as [number, number, number];

describe("light", () => {
  it.each([[[1, 0, 0]], [[0.6, 0.8, 0]], [[0.5, -0.4, 0.3]], [[-0.1, 0.2, -1]]] as [
    number,
    number,
    number,
  ][][])("from %j goes where the geodesic equation takes it", (raw) => {
    const d = unit(raw);
    for (const length of [3, 14, 40]) {
      const [t, x, y, z] = integrate(d, length, 0.05);
      const got = lightFrom(R, d, length);
      [got.q[0] - x, got.q[1] - y, got.z - z, got.ago + t].forEach((e) =>
        expect(Math.abs(e)).toBeLessThan(2e-4),
      );
    }
  });

  it("never comes from further away than R, and from there only if it is level", () => {
    const furthest = (d: [number, number, number]): number =>
      Math.max(
        ...Array.from({ length: 4000 }, (_, i) => Math.hypot(...lightFrom(R, unit(d), i / 40).q)),
      );
    expect(furthest([1, 0, 0])).toBeCloseTo(R, 3);
    // Paper, eqs. 6b and 7: 2aA = R cos θ / √(1 + sin² θ).
    const s = Math.sin(0.5);
    expect(furthest([Math.cos(0.5), 0, s])).toBeCloseTo((R * Math.cos(0.5)) / Math.hypot(1, s), 3);
  });

  it("from level all round comes from yourself, a moment ago, and from behind you", () => {
    for (let i = 0; i < 12; i++) {
      const angle = (i * Math.PI) / 6;
      const d: [number, number, number] = [Math.cos(angle), Math.sin(angle), 0];
      const back = lightFrom(R, d, Math.PI * R);
      expect(Math.hypot(...back.q)).toBeLessThan(1e-9);
      expect(back.ago).toBeCloseTo(roundTrip(R), 9);
      // Just before, going back in time, it is on the other side of you: what you see is your back.
      const near = lightFrom(R, d, Math.PI * R - 1e-3).q;
      expect(near[0] * d[0] + near[1] * d[1]).toBeCloseTo(-1e-3, 6);
    }
    expect(roundTrip(R)).toBeGreaterThan(0);
  });

  it("is straight without rotation", () => {
    const d = unit([0.3, 0.5, -0.2]);
    const far = lightFrom(1e7, d, 20);
    [far.q[0] - 20 * d[0], far.q[1] - 20 * d[1], far.ago - 20].forEach((e) =>
      expect(Math.abs(e)).toBeLessThan(1e-4),
    );
  });
});

describe("moving along", () => {
  const places: Flat[] = [
    [3, -2],
    [-6, 5],
    [0.1, 0],
    [12, 9],
  ];

  it("goes there and back", () => {
    for (const a of places)
      for (const b of places) {
        const { q, phase } = carried(R, a, b);
        const back = seenFrom(R, a, q);
        back.q.forEach((x, i) => expect(x).toBeCloseTo(b[i], 9));
        expect(back.phase).toBeCloseTo(-phase, 9);
        expect(distance(R, a, q)).toBeCloseTo(R * Math.asinh(Math.hypot(...b) / R), 9);
      }
  });

  it("changes no interval: the metric looks the same from everywhere", () => {
    const e: Event = { q: [4, 3], t: 1, heading: 0.7 };
    const small = 1e-5;
    for (const from of places)
      for (const [dt, angle] of [
        [0, 0],
        [1, 1],
        [-0.7, 2.5],
        [2, 4],
      ]) {
        const other: Event = {
          q: [e.q[0] + small * Math.cos(angle), e.q[1] + small * Math.sin(angle)],
          t: e.t + small * dt,
          heading: 0,
        };
        const ds = (a: Event, b: Event): number =>
          interval(
            [a.t, ...(a.q as [number, number]), 0],
            [b.t - a.t, b.q[0] - a.q[0], b.q[1] - a.q[1], 0],
          ) /
          small ** 2;
        expect(ds(carryEvent(R, from, e), carryEvent(R, from, other))).toBeCloseTo(ds(e, other), 3);
      }
  });

  it("turns headings with the paths they belong to", () => {
    // A step in the direction of the heading, in the local axes of that place.
    const e: Event = { q: [4, 3], t: 0, heading: 0.7 };
    const ahead = carried(R, e.q, [1e-5 * Math.cos(0.7), 1e-5 * Math.sin(0.7)]).q;
    const moved = eventSeenFrom(R, [-6, 5], e);
    const movedAhead = eventSeenFrom(R, [-6, 5], { ...e, q: ahead }).q;
    const local = seenFrom(R, moved.q, movedAhead).q;
    expect(Math.atan2(local[1], local[0])).toBeCloseTo(moved.heading, 4);
  });
});

describe("a trip into the past", () => {
  const gain = 18;
  const trip = planTrip(R, [1.5, 3.5], 0, gain, 1.3);

  it("ends before it began, next to where it began", () => {
    expect(trip.departure.t).toBeCloseTo(0, 9);
    expect(trip.arrival.t).toBeCloseTo(-gain, 9);
    expect(distance(R, trip.departure.q, trip.arrival.q)).toBeCloseTo(1.3, 1);
    expect(trip.arrival.q[0]).toBeLessThan(trip.departure.q[0]);
    expect(trip.departure.q[1]).toBeCloseTo(3.5, 9);
  });

  it("is always slower than light, by the metric, and goes forward by its own clock", () => {
    expect(trip.speed).toBeGreaterThan(Math.SQRT1_2);
    expect(trip.speed).toBeLessThan(1);
    let own = 0;
    for (let i = 1; i < trip.way.length; i++) {
      const [a, b] = [trip.way[i - 1], trip.way[i]];
      const middle: Vec4 = [0, (a.q[0] + b.q[0]) / 2, (a.q[1] + b.q[1]) / 2, 0];
      const ds = interval(middle, [b.t - a.t, b.q[0] - a.q[0], b.q[1] - a.q[1], 0]);
      expect(ds).toBeLessThan(0);
      own += Math.sqrt(-ds);
      expect(b.own).toBeGreaterThan(a.own);
    }
    expect(trip.own / own).toBeCloseTo(1, 2);
  });

  it("is seen from the start in two parts: going, and coming back", () => {
    const parts = visibleParts(R, trip, [0, 0], 0);
    expect(parts).toHaveLength(2);
    const [going, coming] = parts;
    expect(going[0].t).toBeCloseTo(0, 9);
    expect(coming[coming.length - 1].t).toBeCloseTo(-gain, 9);
    // They cross the edge of sight.
    expect(Math.hypot(...going[going.length - 1].q)).toBeGreaterThan(0.95 * R);
    expect(Math.hypot(...coming[0].q)).toBeGreaterThan(0.95 * R);
    for (const p of parts)
      for (let i = 1; i < p.length; i++) expect(p[i].t).toBeGreaterThan(p[i - 1].t);
    const [m] = momentAt(going, going[5].t);
    expect(m.own).toBeCloseTo(going[5].own, 9);
  });
});
