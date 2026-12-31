import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type Moment, RoundTrip, homeByTraveller, shortestTrip } from "./round-trip";

const trips = fc
  .record({
    home: fc.double({ min: 6, max: 60, noNaN: true }),
    speed: fc.double({ min: 0.1, max: 0.95, noNaN: true }),
  })
  .map(({ home, speed }) => new RoundTrip(home, speed));
const share = fc.double({ min: 0, max: 1, noNaN: true });
const gamma = (v: number): number => 1 / Math.sqrt(1 - v * v);

describe("the round trip of the twin who travels", () => {
  it("takes less of the traveller's time, by the integral of 1/γ", () => {
    fc.assert(
      fc.property(trips, (trip) => {
        const n = 20000;
        const dt = trip.home / n;
        let [own, away] = [0, 0];
        for (let i = 0; i < n; i++) {
          const { speed } = trip.atHome((i + 0.5) * dt);
          own += dt / gamma(speed);
          away += dt * speed;
        }
        expect(trip.own).toBeLessThan(trip.home);
        expect(own).toBeCloseTo(trip.own, 3);
        expect(away).toBeCloseTo(0, 3);
      }),
      { numRuns: 20 },
    );
  });

  it("comes close to the textbook's 10 and 8 seconds at 0.6 c as the turns take less of it", () => {
    const trip = new RoundTrip(1e6, 0.6);
    expect(trip.own / trip.home).toBeCloseTo(0.8, 5);
  });

  it("is the same journey by either clock", () => {
    fc.assert(
      fc.property(trips, share, (trip, s) => {
        const a = trip.atOwn(s * trip.own);
        const b = trip.atHome(a.home);
        for (const key of ["home", "own", "away", "speed"] as const)
          expect(b[key]).toBeCloseTo(a[key], 6);
      }),
    );
  });

  it("starts and ends at home at rest, and turns half way at the farthest place", () => {
    fc.assert(
      fc.property(trips, share, (trip, s) => {
        const end = trip.atOwn(trip.own);
        expect([end.home, end.away, end.speed]).toEqual([trip.home, 0, 0]);
        expect(trip.atOwn(-1)).toEqual({ home: -1, own: -1, away: 0, speed: 0, rolled: 0 });
        expect(trip.turn.home).toBeCloseTo(trip.home / 2, 9);
        expect(trip.turn.speed).toBeCloseTo(0, 9);
        expect(trip.atOwn(s * trip.own).away).toBeLessThanOrEqual(trip.turn.away + 1e-9);
      }),
    );
  });

  it("lasts long enough to reach the speed asked for", () => {
    const trip = new RoundTrip(1, 0.95);
    expect(trip.home).toBe(shortestTrip(0.95));
    expect(trip.atOwn(trip.own / 4).speed).toBeCloseTo(0.95, 6);
  });

  it("shows each twin the other's clock slowed and sped up by the Doppler factor", () => {
    const trip = new RoundTrip(20, 0.6);
    const pace = (f: (x: number) => number, x: number): number => (f(x + 0.01) - f(x)) / 0.01;
    // Light that reaches the traveller left home `away` seconds before.
    const seenOnBoard = (own: number): number => {
      const m = trip.atOwn(own);
      return m.home - m.away;
    };
    expect(pace(seenOnBoard, 3)).toBeCloseTo(0.5, 6);
    expect(pace(seenOnBoard, trip.own - 3)).toBeCloseTo(2, 6);
    const seenAtHome = (home: number): number => trip.seenAt(home, (away) => away).own;
    expect(pace(seenAtHome, 5)).toBeCloseTo(0.5, 6);
    expect(pace(seenAtHome, 18.5)).toBeCloseTo(2, 6);
  });

  it("is seen at the moment whose light arrives now", () => {
    fc.assert(
      fc.property(trips, share, (trip, s) => {
        const delay = (away: number): number => Math.hypot(away, 0.3);
        const now = s * (trip.home + 5);
        const seen = trip.seenAt(now, delay);
        expect(seen.home + delay(seen.away)).toBeCloseTo(now, 6);
      }),
    );
  });

  it("makes home's clock leap ahead at the turn, by the traveller's reckoning", () => {
    const trip = new RoundTrip(20, 0.6);
    const at = (own: number): number => homeByTraveller(trip.atOwn(own));
    const [early, late] = [at(trip.own / 2 - 0.3), at(trip.own / 2 + 0.3)];
    // 2·v·L, and hardly any time of the traveller's.
    expect(late - early).toBeGreaterThan(1.9 * 0.6 * trip.turn.away);
    // Between the pushes it runs slow by γ, both ways.
    const m = (own: number): Moment => trip.atOwn(own);
    expect(homeByTraveller(m(4)) - homeByTraveller(m(3))).toBeCloseTo(0.8, 9);
  });

  it("rolls its wheels forward all the time, by the road as it is on board", () => {
    const trip = new RoundTrip(10, 0.6);
    let [sum, before] = [0, trip.atHome(0)];
    for (let i = 1; i <= 20_000; i++) {
      const now = trip.atHome((i * 10) / 20_000);
      sum +=
        Math.abs(now.away - before.away) * Math.sqrt(1 - ((now.speed + before.speed) / 2) ** 2);
      expect(now.rolled).toBeGreaterThanOrEqual(before.rolled);
      before = now;
    }
    expect(before.rolled).toBeCloseTo(sum, 5);
    expect(before.rolled).toBeCloseTo(4.581, 3);
  });
});
