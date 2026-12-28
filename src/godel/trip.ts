import { type Event, type Flat, carried, carryEvent, eventSeenFrom } from "./geometry";

/** The trip of a time traveller, and what of it someone else can see. */
export interface Trip {
  /** Where and when they leave, and where and when they are back. */
  readonly departure: Event;
  readonly arrival: Event;
  /** The way between, as seen from the middle of the garden, evenly spread along the way. */
  readonly way: readonly Moment[];
  /** Largest speed against the matter around them (units of c). */
  readonly speed: number;
  /** What the trip takes by their own clock (metres of light travel). */
  readonly own: number;
}

export interface Moment extends Event {
  /** Speed against the matter at rest there (units of c). */
  readonly speed: number;
  /** The traveller's own time since they left (metres of light travel). */
  readonly own: number;
  /** Metres walked, as the traveller's legs count them: the ground is shortened by γ. */
  readonly walked: number;
}

/**
 * Radius of the loop, over R. Beyond 1 a circle can lead into the past. The larger it is, the slower
 * one may go (never slower than c/√2), but the longer it takes.
 */
const LOOP = 2;
/** Length of the way on which they speed up, and slow down, over R. */
const RAMP = 0.2;
const SAMPLES = 600;

/**
 * A loop that starts at `from`, heading towards `heading`, and ends `gap` metres short of it and `gain`
 * before it began. By (5) in Natário 2011 time passes as dt = dl / v − √2 dA, with dA the area swept, so the
 * speed follows from the gain.
 */
export function planTrip(R: number, from: Flat, heading: number, gain: number, gap: number): Trip {
  const x = LOOP;
  const perTurn = R * x * Math.hypot(1, x);
  const end = 2 * Math.PI - gap / perTurn;
  const length = perTurn * end;
  const ramp = RAMP * R;
  // The loop's middle lies to their left, so that they go round it anticlockwise, against the clocks.
  const left = heading + Math.PI / 2;
  const middle = carried(R, from, [R * x * Math.cos(left), R * x * Math.sin(left)]);
  const start = left + Math.PI + 2 * middle.phase;
  const at = (turn: number, t: number): Event => {
    const angle = start + turn;
    const q: Flat = [R * x * Math.cos(angle), R * x * Math.sin(angle)];
    return carryEvent(R, middle.q, { q, t, heading: angle + Math.PI / 2 });
  };
  const offset = at(0, 0).t;
  const drag = Math.SQRT2 * R * x * x;
  const speed = (length + 2 * ramp) / (drag * end - gain - (at(end, 0).t - offset));

  const speedAt = (l: number): number =>
    speed * Math.sqrt(Math.min(1, l / ramp, (length - l) / ramp));
  // ∫ dl / v, exact also where the speed is 0.
  const spent = (l: number): number => {
    const half = (s: number): number => (s < ramp ? 2 * Math.sqrt(s * ramp) : s + ramp);
    return (l < length / 2 ? half(l) : length + 2 * ramp - half(length - l)) / speed;
  };
  const way: Moment[] = [];
  let own = 0;
  let walked = 0;
  let last = 0;
  for (let i = 0; i <= SAMPLES; i++) {
    // Closer together at the ends, where the speed changes.
    const f = i / SAMPLES;
    const l = length * f * f * (3 - 2 * f);
    if (i > 0) {
      const v = speedAt((l + last) / 2);
      const slow = Math.sqrt(1 - v * v);
      own += (spent(l) - spent(last)) * slow;
      walked += (l - last) * slow;
    }
    last = l;
    const e = at(l / perTurn, spent(l) - (drag * l) / perTurn - offset);
    way.push({ ...e, speed: speedAt(l), own, walked });
  }
  return { departure: way[0], arrival: way[SAMPLES], way, speed, own };
}

/** Fewer than this many moments make no visible part. */
const LEAST = 2;

/**
 * The parts of the way that someone at `place` can see, in their own coordinates, with times from
 * `now` on their clock. Within R of them t always grows along a way, even on one into the past, so each
 * part is a plain function of t: "where was the traveller when this light left?" has one answer.
 */
export function visibleParts(R: number, trip: Trip, place: Flat, now: number): Moment[][] {
  const parts: Moment[][] = [];
  let part: Moment[] = [];
  const close = (): void => {
    if (part.length >= LEAST) parts.push(part);
    part = [];
  };
  for (const m of trip.way) {
    const seen = eventSeenFrom(R, place, m);
    const inSight = Math.hypot(...seen.q) < 1.02 * R;
    const last = part[part.length - 1];
    if (last && (!inSight || seen.t - now <= last.t)) close();
    if (inSight) part.push({ ...m, ...seen, t: seen.t - now });
  }
  close();
  return parts;
}

/** One moment between two: at time t in a part. */
export function momentAt(part: readonly Moment[], t: number, from = 0): [Moment, number] {
  let i = from;
  while (i < part.length - 2 && part[i + 1].t < t) i++;
  const [a, b] = [part[i], part[i + 1]];
  const f = Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t)));
  const mix = (p: number, q: number): number => p + f * (q - p);
  const turn = Math.PI * 2 * Math.round((b.heading - a.heading) / (2 * Math.PI));
  return [
    {
      q: [mix(a.q[0], b.q[0]), mix(a.q[1], b.q[1])],
      t,
      heading: mix(a.heading, b.heading - turn),
      speed: mix(a.speed, b.speed),
      own: mix(a.own, b.own),
      walked: mix(a.walked, b.walked),
    },
    i,
  ];
}
