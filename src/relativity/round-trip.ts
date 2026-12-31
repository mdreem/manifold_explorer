/**
 * The journey of the twin who travels: from rest away from home at an even speed, a turn, and back
 * to rest at home. Every change of speed is felt as the same steady push, so the way through
 * spacetime is made of straight lines and hyperbolas, and all that is asked of it has a formula.
 *
 * Times are in seconds and distances in light-seconds, both by the clocks and rods of home.
 */

/** The push at the start, the turn and the end: the gain of rapidity per second on board. */
const PUSH = 2.5;

/** A moment of the traveller. */
export interface Moment {
  /** By the clocks at home. */
  readonly home: number;
  /** By the traveller's own clock. */
  readonly own: number;
  /** Distance from home. */
  readonly away: number;
  /** Speed away from home, in units of c; negative on the way back. */
  readonly speed: number;
  /**
   * Length of the road that has gone by, by the traveller's own rods (light-seconds). A road that goes by
   * faster is shorter, so this is a sum over the way: ∫ |v| dτ.
   */
  readonly rolled: number;
}

/** A stretch with an even push, from its beginning on. */
interface Leg {
  readonly home: number;
  readonly own: number;
  readonly away: number;
  readonly rapidity: number;
  /** Gain of rapidity per second on board. */
  readonly push: number;
  readonly rolled: number;
}

/** ∫ |tanh η| dη from 0 to the rapidity η. */
const roll = (rapidity: number): number => Math.sign(rapidity) * Math.log(Math.cosh(rapidity));

/** The traveller `s` of their own seconds into a stretch. */
function onLeg(leg: Leg, s: number): Moment & { readonly rapidity: number } {
  const { push, rapidity: from } = leg;
  const rapidity = from + push * s;
  const [t, x] = push
    ? [
        (Math.sinh(rapidity) - Math.sinh(from)) / push,
        (Math.cosh(rapidity) - Math.cosh(from)) / push,
      ]
    : [Math.cosh(from) * s, Math.sinh(from) * s];
  return {
    home: leg.home + t,
    own: leg.own + s,
    away: leg.away + x,
    speed: Math.tanh(rapidity),
    rolled:
      leg.rolled + Math.abs(push ? (roll(rapidity) - roll(from)) / push : Math.tanh(from) * s),
    rapidity,
  };
}

/** The traveller's own seconds from the beginning of a stretch until home's clocks show `home`. */
function secondsInto({ home: start, rapidity, push }: Leg, home: number): number {
  const t = home - start;
  return push
    ? (Math.asinh(Math.sinh(rapidity) + push * t) - rapidity) / push
    : t / Math.cosh(rapidity);
}

/** The shortest trip (s at home) in which there is time to reach `speed`. */
export const shortestTrip = (speed: number): number => (4 * Math.sinh(Math.atanh(speed))) / PUSH;

export class RoundTrip {
  private readonly legs: readonly Leg[];
  /** How long it takes by the traveller's own clock (s). */
  readonly own: number;
  /** How long it takes at home (s): as asked for, or as long as reaching the speed takes. */
  readonly home: number;
  /** Where they turn, and the farthest that they get. */
  readonly turn: Moment;

  constructor(
    home: number,
    /** Even speed on both ways, between 0 and 1. */
    readonly speed: number,
  ) {
    this.home = Math.max(home, shortestTrip(speed));
    const top = Math.atanh(speed);
    const push = top / PUSH;
    const cruise = (this.home - shortestTrip(speed)) / (2 * Math.cosh(top));
    const legs: Leg[] = [{ home: 0, own: 0, away: 0, rapidity: 0, push: PUSH, rolled: 0 }];
    const then = (seconds: number, next: number): void => {
      legs.push({ ...onLeg(legs[legs.length - 1], seconds), push: next });
    };
    then(push, 0);
    then(cruise, -PUSH);
    then(2 * push, 0);
    then(cruise, PUSH);
    then(push, 0);
    const end = legs[legs.length - 1];
    this.own = end.own;
    // At home and at rest, without what rounding has left.
    legs[legs.length - 1] = { ...end, home: this.home, away: 0, rapidity: 0 };
    this.legs = legs;
    this.turn = this.atOwn(this.own / 2);
  }

  /** The last stretch that has begun. */
  private leg(begun: (leg: Leg) => boolean): Leg {
    let i = this.legs.length - 1;
    while (i > 0 && !begun(this.legs[i])) i--;
    return this.legs[i];
  }

  /** The traveller when their own clock shows `own`. Before 0 and after the end they are at home. */
  atOwn(own: number): Moment {
    if (own <= 0) return { home: own, own, away: 0, speed: 0, rolled: 0 };
    const leg = this.leg((l) => own >= l.own);
    return onLeg(leg, own - leg.own);
  }

  /** The traveller when the clocks at home show `home`. */
  atHome(home: number): Moment {
    if (home <= 0) return { home, own: home, away: 0, speed: 0, rolled: 0 };
    const leg = this.leg((l) => home >= l.home);
    return onLeg(leg, secondsInto(leg, home));
  }

  /**
   * The moment of the traveller that is seen at `home` by somebody at rest, whom light from the
   * distance `away` reaches after `delay(away)` seconds.
   */
  seenAt(home: number, delay: (away: number) => number): Moment {
    // They are slower than light, so what is seen only ever goes forward: halve the interval.
    let [early, late] = [home - delay(this.turn.away) - delay(0), home];
    for (let i = 0; i < 50; i++) {
      const middle = (early + late) / 2;
      if (middle + delay(this.atHome(middle).away) < home) early = middle;
      else late = middle;
    }
    return this.atHome(late);
  }
}

/**
 * What home's clock shows at the same time, as the traveller reckons it at a moment: "the same time" is
 * that of somebody who moves evenly at the traveller's present speed. Dolby and Gull (2001) discuss
 * other conventions.
 */
export const homeByTraveller = ({ home, away, speed }: Moment): number => home - speed * away;
