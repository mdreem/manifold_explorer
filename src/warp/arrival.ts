/**
 * A warp bubble that comes at full speed, brakes and stops. Alcubierre's metric allows any course, so
 * only v changes with time here: see geometry.ts for the rest. Light still moves as before at
 * each moment, but E is no longer kept, because the river now changes.
 *
 * Time t counts from the stop, and places x along the track from where the bubble stops. Before the stop both are
 * negative. After it v = 0, so space is flat and nothing is left of the bubble.
 */
import {
  type Bubble,
  DARK,
  type Ray,
  type Traced,
  type Vec3,
  along,
  change,
  drift,
  entry,
  reachOf,
  stepLength,
} from "./geometry";

export interface Stop {
  /** Speed before it brakes, in units of c. */
  readonly v: number;
  /** How long it brakes. */
  readonly brake: number;
}

/** 0 once it has stopped, 1 before it brakes. */
const toCome = ({ brake }: Stop, t: number): number => Math.min(1, Math.max(0, -t / brake));

/** Its speed at time t. It eases out and in, without a jolt. */
export function speedAt(stop: Stop, t: number): number {
  const s = toCome(stop, t);
  return stop.v * s * s * (3 - 2 * s);
}

/** Where it is at time t: minus the way that it still has to go. */
export function placeAt(stop: Stop, t: number): number {
  const s = toCome(stop, t);
  const cruise = Math.max(-t - stop.brake, 0);
  return -stop.v * (stop.brake * s ** 3 * (1 - s / 2) + cruise);
}

/** When it still has this far to go. A bubble that hardly moves gets no more than LOOK_BACK of time for it. */
export function timeAt(stop: Stop, way: number): number {
  let [low, high] = [-LOOK_BACK, 0];
  for (let i = 0; i < 40; i++) {
    const mid = (low + high) / 2;
    if (placeAt(stop, mid) < -way) low = mid;
    else high = mid;
  }
  return low;
}

/** One RK4 step back in time from time t, of length h. */
function stepAt(b: Bubble, stop: Stop, y: Ray, t: number, h: number): Ray {
  const at = (time: number): Bubble => ({ ...b, v: speedAt(stop, time) });
  const go = (k: Ray, d: number): Ray => ({ at: along(y.at, k.at, d), q: along(y.q, k.q, d) });
  const half = at(t - h / 2);
  const k1 = change(at(t), y);
  const k2 = change(half, go(k1, h / 2));
  const k3 = change(half, go(k2, h / 2));
  const k4 = change(at(t - h), go(k3, h));
  const mean = (p: "at" | "q"): Vec3 =>
    [0, 1, 2].map((i) => (k1[p][i] + 2 * k2[p][i] + 2 * k3[p][i] + k4[p][i]) / 6) as Vec3;
  return { at: along(y.at, mean("at"), h), q: along(y.q, mean("q"), h) };
}

/**
 * Follows the ray that an observer at X (bubble's frame) sees at time t in direction q, as `trace` does for constant
 * speed. `b.v` is not used: the speed is that of `stop`.
 */
export function traceArrival(
  b: Bubble,
  stop: Stop,
  t: number,
  at: Vec3,
  q: Vec3,
  opts: { scale?: number; maxSteps?: number } = {},
): Traced {
  const fast = { ...b, v: stop.v };
  const reach = reachOf(b);
  let y: Ray = { at, q };
  let time = 0;
  const path = [at];
  const times = [0];
  const note = (next: Ray, h: number) => {
    y = next;
    time += h;
    path.push(y.at);
    times.push(time);
  };
  if (t > 0) note({ at: along(at, drift({ ...b, v: 0 }, q), t), q }, t);
  for (let i = 0; i < (opts.maxSteps ?? 20000); i++) {
    const now = t - time;
    const r = Math.hypot(...y.at);
    if (r >= reach && now <= -stop.brake) {
      const s = entry(fast, y, reach);
      if (s === undefined) return { out: true, end: y, time, path, times };
      if (s > 1e-6) {
        note({ at: along(y.at, drift(fast, y.q), s), q: y.q }, s);
        continue;
      }
    }
    const h = stepLength(fast, r, opts.scale ?? 0.05);
    note(stepAt(b, stop, y, now, h), h);
    if (Math.hypot(...y.q) > DARK * Math.hypot(...q)) break;
  }
  return { out: false, end: y, time, path, times };
}

/** One sight of the bubble: when its light left it, where it was, and how fast it went. */
export interface Sight {
  readonly t: number;
  readonly x: number;
  readonly v: number;
}

/** How far back in time to look for sights, and in which steps. */
const LOOK_BACK = 200;
const LOOK_STEP = 0.1;

/**
 * When light that left the bubble at time t reaches a place at rest, if it goes straight. `carried`: how far the
 * bubble took it along before that, as in `imagesOf`.
 */
const arrives = (stop: Stop, [x, y, z]: Vec3, t: number, carried: number): number =>
  t + Math.hypot(x - placeAt(stop, t), y, z) - carried;

/**
 * Where someone at rest at `place` (counted from where the bubble stops) sees the bubble at time t. As in
 * `imagesOf` this is about right, for the map, and `ship` is the image with the ship in it. `old` shows the way
 * here in reverse: while it outran its light, what it sent later came first.
 */
export function sightsOf(
  stop: Stop,
  radius: number,
  place: Vec3,
  t: number,
): { ship?: Sight; old?: Sight } {
  const sights = (carried: number): Sight[] => {
    const found: Sight[] = [];
    const seen = (time: number) => arrives(stop, place, time, carried) <= t;
    for (let i = 1; i * LOOK_STEP < LOOK_BACK; i++) {
      let [low, high] = [t - i * LOOK_STEP, t - (i - 1) * LOOK_STEP];
      const above = seen(high);
      if (above === seen(low)) continue;
      for (let n = 0; n < 24; n++) {
        const mid = (low + high) / 2;
        if (seen(mid) === above) high = mid;
        else low = mid;
      }
      found.push({ t: low, x: placeAt(stop, low), v: speedAt(stop, low) });
    }
    return found;
  };
  const [ship] = sights(radius);
  const old = sights(0).at(-1);
  return { ship, old: old && old.v > 1 ? old : undefined };
}

/**
 * When someone at `place` first sees the ship on the last `way` of its course. Faster than light, that is a moment
 * when it already brakes: what it sent before comes later or is held up in the front wall until then.
 */
export function firstSight(stop: Stop, radius: number, place: Vec3, way: number): number {
  let first = arrives(stop, place, 0, radius);
  for (let t = -LOOK_STEP; t > -LOOK_BACK && placeAt(stop, t) > -way; t -= LOOK_STEP)
    first = Math.min(first, arrives(stop, place, t, radius));
  return first;
}
