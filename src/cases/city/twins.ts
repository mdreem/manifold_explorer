import { clockText } from "../../city/clock";
import { EYE } from "../../city/walk";
import { PITCH } from "../../city/street";
import { type Moment, RoundTrip, homeByTraveller } from "../../relativity/round-trip";
import type { V3 } from "../../relativity/worldline";
import type { Course } from "../../shell/case";
import type { CityKnobs } from "./knobs";

/** The twins' trip in the city: one waits under a clock, the other drives up the street and back. */

/** Where the traveller sets out, on the middle line of the street, and drives north from. */
const START: V3 = [PITCH / 2, 0, 53];
/** Where the other twin stands. */
const TWIN: V3 = [PITCH / 2 - 1.7, 0, 56.4];
/** The clock at home. */
const CLOCK: V3 = [PITCH / 2, 0, 57.4];
/** How far the clocks along the street are from its middle (m): between the cars that drive and park. */
const ASIDE = 3.5;
/** The twins wait this long before they part (s). */
const BEFORE = 1;

export type Seat = Exclude<CityKnobs["twins"], "off">;

/** The clocks as the twin whose view is drawn has them: figures in seconds. */
export interface Readings {
  /** Their own. */
  readonly own: number;
  /** The other twin's, in the light that arrives now. */
  readonly seen: number;
  /** The other twin's at the same time, as they reckon it. */
  readonly reckoned: number;
}

const clamp = (x: number, most: number): number => Math.min(most, Math.max(0, x));
const distance = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const eyes = ([x, , z]: V3): V3 => [x, EYE, z];

export class Twins {
  /** The clocks at home, now for whoever watches. Before 0 the twins are still together. */
  private _home = -BEFORE;
  private _trip = new RoundTrip(10, 0.6);
  private _seat: Seat = "travel";
  /** Speed of light (m/s), and whether what is seen is delayed by it. */
  private c = 10;
  private delay = true;
  private reached: string[] = [];

  get trip(): RoundTrip {
    return this._trip;
  }
  get seat(): Seat {
    return this._seat;
  }
  get home(): number {
    return this._home;
  }

  follow({ twins, tripSpeed, tripTime, c, delay }: CityKnobs): void {
    if (twins !== "off") this._seat = twins;
    if (this._trip.speed !== tripSpeed || this._trip.home !== tripTime)
      this._trip = new RoundTrip(tripTime, tripSpeed);
    this.c = c;
    this.delay = delay;
  }

  restart(): void {
    this._home = -BEFORE;
  }

  goTo(home: number): void {
    this._home = home;
  }

  /** The traveller now, by the clocks at home. */
  get traveller(): Moment {
    return this._trip.atHome(this._home);
  }

  /** What the clock on the traveller's roof is seen to show from home. */
  get roofClock(): number {
    return clamp(this.car().moment.own, this._trip.own);
  }

  /** Light-seconds from where the traveller sets out back to the clock at home. */
  get clockBehind(): number {
    return this.delay ? (CLOCK[2] - START[2]) / this.c : 0;
  }

  /** Lets time pass on the clock of whoever watches. Gives the seconds that pass in the city. */
  advance(seconds: number): number {
    const before = this._home;
    this._home =
      this._seat === "travel"
        ? this._trip.atOwn(this.traveller.own + seconds).home
        : before + seconds;
    const { turn, home } = this._trip;
    const passed = (t: number): boolean => before < t && this._home >= t;
    // Those at home see the turn only when its light gets there.
    const turned = this._seat === "travel" ? 0 : this.lightFrom(this.road(turn.away));
    if (passed(turn.home + turned)) this.reached.push("turned");
    // When both clocks have stopped in the picture too.
    if (passed(home + this.lightFrom(CLOCK, eyes(START)))) this.reached.push("reunited");
    return this._home - before;
  }

  achieved(): string[] {
    return this.reached.splice(0);
  }

  /** A place on the street, so many light-seconds from home (m). */
  private road(away: number): V3 {
    return [START[0], START[1], START[2] - away * this.c];
  }

  /** Seconds that light takes from a place to the eyes. */
  private lightFrom(place: V3, eye: V3 = this.eye): number {
    return this.delay ? distance(place, eye) / this.c : 0;
  }

  get eye(): V3 {
    return eyes(this._seat === "travel" ? this.road(this.traveller.away) : TWIN);
  }

  /** The velocity of whoever watches, through the city. */
  get velocity(): V3 {
    return [0, 0, this._seat === "travel" ? -this.traveller.speed : 0];
  }

  readings(): Readings {
    const { own, home } = this._trip;
    const now = this.traveller;
    if (this._seat === "travel")
      return {
        own: clamp(now.own, own),
        seen: this.cityClock(CLOCK),
        reckoned: clamp(homeByTraveller(now), home),
      };
    return {
      own: clamp(this._home, home),
      seen: this.roofClock,
      reckoned: clamp(now.own, own),
    };
  }

  /** How far the trip is, by the clock of whoever watches. */
  course(): Course {
    const { own, turn, home } = this._trip;
    const [whole, half] = this._seat === "travel" ? [own, turn.own] : [home, turn.home];
    return {
      at: this.readings().own / whole,
      stops: [
        { at: 0, label: "Start" },
        { at: half / whole, label: "Turn" },
        { at: 1, label: "Home" },
      ],
    };
  }

  /** The same in words. */
  status(): string {
    const { own, turn, home } = this._trip;
    const travels = this._seat === "travel";
    if (this._home <= 0) return "Together, about to part";
    if (this._home >= home) {
      const [yours, other] = (travels ? [own, home] : [home, own]).map(clockText);
      return `Together again: you ${yours} s, your twin ${other} s`;
    }
    const part = this._home < turn.home ? "way out" : "way back";
    const clock = `your clock ${clockText(this.readings().own)} s`;
    return `${travels ? "On the" : "Your twin is on the"} ${part} · ${clock}`;
  }

  /** What a clock that stands at a place in the city is seen to show. All of them agree with home's. */
  cityClock(place: V3): number {
    return clamp(this._home - this.lightFrom(place), this._trip.home);
  }

  readonly homeClock: V3 = CLOCK;

  /** The clocks along the street, one for each second that light needs from home, and one at the turn. */
  streetClocks(): V3[] {
    const far = this._trip.turn.away;
    const places = Array.from({ length: Math.ceil(far - 0.3) - 1 }, (_, i) => i + 1);
    return [...places, far].map((away) => {
      const [x, y, z] = this.road(away);
      return [x + ASIDE, y, z];
    });
  }

  /** The twin at home as the traveller sees them, with the seconds that they have stood there. */
  twin(): { readonly at: V3; readonly time: number } | undefined {
    if (this._seat !== "travel") return undefined;
    return { at: TWIN, time: Math.max(0, this._home - this.lightFrom(TWIN) + BEFORE) };
  }

  /** The traveller's car as it is seen from home: when its light left, and where it was then. */
  car(): { readonly moment: Moment; readonly at: V3; readonly onTheWayBack: boolean } {
    const from = (away: number): number => this.lightFrom(this.road(away));
    const moment = this._trip.seenAt(this._home, from);
    const onTheWayBack = moment.home > this._trip.turn.home;
    return { moment, at: this.road(moment.away), onTheWayBack };
  }
}
