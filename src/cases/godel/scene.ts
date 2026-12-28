import { eventSeenFrom, radiusOf, seenFrom } from "../../godel/geometry";
import type { Flat } from "../../godel/geometry";
import { type Ball, type Standing, packParams, packWay } from "../../godel/params";
import { type Moment, type Trip, planTrip, visibleParts } from "../../godel/trip";
import { boostFrame } from "../../math/boost";
import { boostVelocity } from "../observer-boost";
import type { GodelKnobs } from "./knobs";
import type { GodelSim } from "./sim";

/** Metres that light covers in a second. Only the ratio to the garden's size matters. */
export const LIGHT = 3;
/** Your eyes above the floor, and in front of your middle (m), as for the avatar in people.json. */
export const EYES = 1.686;
const EYES_AHEAD = 0.168;
/** Where the traveller starts, and the way they set off. */
const HOME: Flat = [0.9, 4.2];
const HEADING = 0;
/** How far beside their start they are back (m), and how long before it (in units of R). */
const GAP = 1.3;
const GAIN = 1.8;
/** Time shown before and after the traveller leaves, in units of R. */
const BEFORE = 4.4;
const AFTER = 3.4;
/** Slower than this (turns per minute) no loop is shown: it would be larger than anyone could wait for. */
export const LEAST_ROTATION = 0.5;

const EARTH_RADIUS = 0.8;
const EARTH_HEIGHT = 3.2;
const EARTH_WAY = 0.3 * Math.PI;
/** Where the column of lanterns stands. */
export const COLUMN: Flat = [-3, -2.5];
/** Seconds that the Earth takes to drift out and back. */
const EARTH_PERIOD = 100;
/** The Earth goes no further than this many metres times its knob, in space that is nearly flat. */
const EARTH_REACH = 14;

/** The Gödel radius (m). Without rotation it is not infinite, but so large that nothing shows it. */
export function edgeOf(k: Pick<GodelKnobs, "rotation">): number {
  const omega = (k.rotation * 2 * Math.PI) / 60 / LIGHT;
  return Math.min(1e5, radiusOf(Math.max(omega, 1e-9)));
}

export const tripFor = (k: GodelKnobs): Trip | undefined => {
  if (!k.traveller || k.rotation < LEAST_ROTATION) return undefined;
  const R = edgeOf(k);
  return planTrip(R, HOME, HEADING, GAIN * R, GAP);
};

/** First and last moment shown (metres of light travel; 0 is when the traveller leaves). */
export const showTimes = (R: number): [number, number] => [-BEFORE * R, AFTER * R];
/** What the traveller's clock shows when they leave (s). It starts a little before the show. */
export const clockAtStart = (R: number): number => ((BEFORE + 1) * R) / LIGHT;

/** How far out the Earth is, over the edge of sight, `seconds` after the start. */
export const earthAt = (k: GodelKnobs, seconds: number): number =>
  k.earth === "still" ? k.earthAt : 0.75 - 0.45 * Math.cos((2 * Math.PI * seconds) / EARTH_PERIOD);

export function earthPlace(k: GodelKnobs, seconds: number): Flat | undefined {
  if (k.earth === "none") return undefined;
  const r = earthAt(k, seconds) * Math.min(edgeOf(k), EARTH_REACH);
  return [r * Math.cos(EARTH_WAY), r * Math.sin(EARTH_WAY)];
}

type Camera = Pick<GodelSim, "k" | "at" | "axes" | "time" | "trip" | "seconds">;

/** The horizontal way that you face, also when you look straight up or down. */
export function facing({ axes: [, up, back] }: Pick<Camera, "axes">): Flat {
  const ahead: Flat = [-back[0], -back[1]];
  const l = Math.hypot(...ahead);
  if (l > 0.05) return [ahead[0] / l, ahead[1] / l];
  const s = back[2] > 0 ? 1 : -1;
  const m = Math.hypot(up[0], up[1]) || 1;
  return [(s * up[0]) / m, (s * up[1]) / m];
}

export function earthSeen(c: Camera): Ball | undefined {
  const place = earthPlace(c.k, c.seconds);
  if (!place) return undefined;
  const { q, phase } = seenFrom(edgeOf(c.k), [c.at[0], c.at[1]], place);
  return { q, z: EARTH_HEIGHT - c.at[2], radius: EARTH_RADIUS, turn: -2 * phase };
}

/** The traveller as the camera's own coordinates have them: before and after the trip, and on the way. */
export interface Seen {
  readonly before: Standing;
  readonly after?: Standing;
  readonly parts: readonly (readonly Moment[])[];
}

export function travellerSeen(c: Camera, who?: number): Seen | undefined {
  const { k, at, time, trip } = c;
  if (!k.traveller) return undefined;
  const R = edgeOf(k);
  const place: Flat = [at[0], at[1]];
  const z = -at[2];
  const FOREVER = 1e9;
  if (!trip) {
    const e = eventSeenFrom(R, place, { q: HOME, t: 0, heading: HEADING });
    const clock = time / LIGHT;
    return {
      before: { q: e.q, z, heading: e.heading, from: -FOREVER, to: FOREVER, clock, who },
      parts: [],
    };
  }
  const start = clockAtStart(R);
  const [left, back] = [trip.departure, trip.arrival].map((e) => eventSeenFrom(R, place, e));
  const stand = (e: typeof left, clock: number, before: boolean): Standing => {
    const t = e.t - time;
    return {
      ...{ q: e.q, z, heading: e.heading, who, clock: clock - t / LIGHT },
      ...(before ? { from: -FOREVER, to: t } : { from: t, to: FOREVER }),
    };
  };
  return {
    before: stand(left, start, true),
    after: stand(back, start + trip.own / LIGHT, false),
    parts: visibleParts(R, trip, place, time),
  };
}

/** The camera's tetrad as (x, y, z; t) for someone at rest there. */
export const cameraFrame = ({ k, axes }: Pick<Camera, "k" | "axes">): Float64Array[] =>
  boostFrame(
    [[0, 0, 0, 1], ...axes.map((a) => [...a, 0])],
    boostVelocity(k),
    Math.hypot(...boostVelocity(k)),
  );

/** Where people begin in their buffer, and the walk of the traveller. */
export interface Cast {
  readonly you: number;
  readonly traveller: number;
  readonly gait: (walked: number) => number;
}

/** Writes what the shaders need for a picture this large. */
export function writeScene(
  params: Float32Array,
  way: Float32Array,
  sim: GodelSim,
  cast: Cast | undefined,
  width: number,
  height: number,
): void {
  const { k, at } = sim;
  const fy = 1 / Math.tan((k.fov * Math.PI) / 360);
  const seen = travellerSeen(sim, cast?.traveller);
  const [fx, fz] = facing(sim);
  const you: Standing = {
    q: [-EYES_AHEAD * fx, -EYES_AHEAD * fz],
    z: -EYES,
    heading: Math.atan2(fz, fx),
    from: -1e9,
    to: 1e9,
    clock: 0,
    who: k.yourself ? cast?.you : undefined,
  };
  packParams(params, {
    R: edgeOf(k),
    q: [at[0], at[1]],
    z: at[2],
    frame: cameraFrame(sim),
    fx: (fy * height) / width,
    fy,
    pixel: 2 / (fy * height),
    c: LIGHT,
    doppler: k.doppler,
    beaming: k.beaming,
    exposure: k.exposure,
    brightness: sim.brightness,
    floor: { none: 0, glass: 1, stone: 2 }[k.floor],
    lanterns: k.lanterns ? seenFrom(edgeOf(k), [at[0], at[1]], COLUMN).q : undefined,
    stars: k.stars,
    parts: cast && seen ? Math.min(seen.parts.length, 3) : 0,
    earth: earthSeen(sim),
    traveller: seen ? cast?.traveller : undefined,
    bodies: [you, seen?.before, seen?.after],
  });
  if (cast && seen) packWay(way, seen.parts, LIGHT, clockAtStart(edgeOf(k)), cast.gait);
}
