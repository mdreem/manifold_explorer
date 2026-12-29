import { seeded } from "../math/random";
import { type V3, lookBack, lookBackAlong } from "../relativity/worldline";
import { KERB, LANE, PITCH } from "./street";

/**
 * Traffic on a perfect green wave. All cars drive at the same even speed. Those on the streets
 * along x reach a crossing at the start of each period of the lights, those along z half a period
 * later, so nobody ever has to brake: a car's path is a straight line in spacetime, and the
 * light it sent out can be followed back exactly.
 *
 * Positions are city coordinates, speeds are in units of c. Instead of a time, functions take the
 * metres driven or walked so far, so that nothing jumps when a speed is changed.
 */

/** Cars come in groups that start one block apart; this many places are in a group (m apart). */
const PLACES = [-8.6, 0, 8.6] as const;

export interface Car {
  /** Where it is seen: its foot when the light left it. */
  readonly seen: V3;
  /** Where it is now. */
  readonly now: V3;
  /** Velocity in units of c. */
  readonly velocity: V3;
  /** Heading in quarter turns: 0 drives towards −z. */
  readonly turn: number;
  readonly style: number;
  readonly paint: number;
}

const mod = (x: number, m: number): number => ((x % m) + m) % m;

/** A lasting random number for one place in one group (primes of Teschner et al. 2003). */
const lot = (a: number, b: number, c: number): (() => number) =>
  seeded((Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) >>> 0);

/**
 * The cars that are seen within `reach` metres of `eye`, which have driven `driven` metres and
 * drive at `beta`.
 * `density` is the share of places taken. Without `delay` they are seen where they are now.
 */
export function carsInSight(
  eye: V3,
  driven: number,
  beta: number,
  density: number,
  reach: number,
  delay = true,
): Car[] {
  const cars: Car[] = [];
  for (const along of [0, 2] as const) {
    const across = 2 - along;
    const phase = along === 0 ? 0 : PITCH / 2;
    const n = Math.ceil(reach / PITCH) + 1;
    const middle = Math.round(eye[across] / PITCH - 0.5);
    for (let street = middle - n; street <= middle + n; street++)
      for (const dir of [1, -1]) {
        // They keep to the right: towards +x (east) on the +z (south) side, and so on.
        const side = along === 0 ? dir : -dir;
        const line = (street + 0.5) * PITCH + side * LANE;
        // How far up and down this street cars are seen.
        const seen = Math.sqrt(reach ** 2 - (line - eye[across]) ** 2);
        if (Number.isNaN(seen)) continue;
        const velocity: [number, number, number] = [0, 0, 0];
        velocity[along] = dir * beta;
        // Group g is at `g·PITCH + dir·(driven + phase)`, counted from a crossing.
        const drift = dir * (driven + phase) + PITCH / 2;
        // Light from within reach was at most `reach` on its way, in which a car goes β times that.
        const gone = delay ? dir * beta * reach : 0;
        const from = eye[along] - seen + Math.min(0, gone) - PLACES[2];
        const to = eye[along] + seen + Math.max(0, gone) - PLACES[0];
        const first = Math.ceil((from - drift) / PITCH);
        const last = Math.floor((to - drift) / PITCH);
        for (let g = first; g <= last; g++)
          PLACES.forEach((offset, p) => {
            const rnd = lot(2 * street + (dir > 0 ? 1 : 0), g, 2 * p + (along === 0 ? 1 : 0));
            if (rnd() >= density) return;
            const now: [number, number, number] = [0, 0, 0];
            now[along] = g * PITCH + drift + offset;
            now[across] = line;
            const away = now.map((x, i) => x - eye[i]) as unknown as V3;
            const s = delay ? lookBack(away, velocity) : 0;
            if ((delay ? s : Math.hypot(...away)) > reach) return;
            const kind = rnd();
            // A bus needs the middle of a group to itself, so it only comes there.
            const style = kind < 0.12 && p === 1 ? 3 : kind < 0.25 ? 2 : kind < 0.62 ? 0 : 1;
            cars.push({
              now,
              seen: now.map((x, i) => x - velocity[i] * s) as unknown as V3,
              velocity,
              turn: along === 0 ? -dir : dir > 0 ? 2 : 0,
              style,
              paint: Math.floor(rnd() * 8),
            });
          });
      }
  }
  return cars;
}

export type LightState = "red" | "amber" | "green";

/** What a signal shows when the cars have driven `driven` metres, for traffic along x or z. */
export function lightState(along: "x" | "z", driven: number): LightState {
  // Metres that the middle of a group still has to go to the crossing, or has gone past it.
  const gone = mod(driven + (along === "x" ? 0 : PITCH / 2) + PITCH / 2, PITCH) - PITCH / 2;
  if (gone > -15 && gone < 14) return "green";
  return gone >= 14 && gone < 16.5 ? "amber" : "red";
}

export interface Pedestrian {
  readonly seen: V3;
  readonly velocity: V3;
  /** Heading in quarter turns: 0 walks towards −z. */
  readonly turn: number;
  /** Metres walked when the light left. */
  readonly distance: number;
}

/** Rounded corner of a pedestrian's way round a block (m). */
const BEND = 1.6;

/** A place on the way round a block, `s` metres along, on a square with half side `half`. */
export function roundTheBlock(s: number, half: number): { at: [number, number]; heading: number } {
  const straight = 2 * (half - BEND);
  const arc = (Math.PI / 2) * BEND;
  const side = straight + arc;
  const way = mod(s, 4 * side);
  const k = Math.floor(way / side);
  const u = way - k * side;
  // Along the +z side towards +x, then round the corner: heading is the angle from +x to −z.
  let [x, z, a] = [-straight / 2 + u, half, 0];
  if (u > straight) {
    a = (u - straight) / BEND;
    x = straight / 2 + BEND * Math.sin(a);
    z = half - BEND + BEND * Math.cos(a);
  }
  const q = (Math.PI / 2) * k;
  const [c, sn] = [Math.cos(q), Math.sin(q)];
  return { at: [c * x + sn * z, -sn * x + c * z], heading: a + q };
}

/**
 * The walkers of block (i, j) as seen from `eye`: a walker of average speed has walked `walked`
 * metres and walks at `pace` (units of c). Without `delay` they are seen where they are now.
 */
export function walkersOf(
  [i, j]: readonly [number, number],
  count: number,
  eye: V3,
  walked: number,
  pace: number,
  delay = true,
): Pedestrian[] {
  const rnd = lot(i, j, 7);
  return Array.from({ length: count }, () => {
    const start = 1000 * rnd();
    const way = rnd() < 0.5 ? 1 : -1;
    const brisk = 0.75 + 0.5 * rnd();
    const beta = pace * brisk;
    // Those who go the other way walk nearer the houses.
    const half = KERB - (way > 0 ? 1.6 : 2.4) - 0.3 * rnd();
    const at = (ago: number): { p: V3; heading: number } => {
      const { at, heading } = roundTheBlock(way * (start + brisk * walked - beta * ago), half);
      return { p: [i * PITCH + at[0], 0.14, j * PITCH + at[1]], heading };
    };
    const from = (s: number): V3 => at(s).p.map((x, n) => x - eye[n]) as unknown as V3;
    const ago = delay ? lookBackAlong(from) : 0;
    const { p, heading } = at(ago);
    const a = heading + (way > 0 ? 0 : Math.PI);
    return {
      seen: p,
      velocity: [beta * Math.cos(a), 0, -beta * Math.sin(a)],
      turn: a / (Math.PI / 2) - 1,
      distance: start + brisk * walked - beta * ago,
    };
  });
}
