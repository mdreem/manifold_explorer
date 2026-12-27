/**
 * Streaks in the thin disc. Turbulence makes clumps of gas a little hotter or cooler than the rest, and
 * the disc turns faster further in, so it pulls every clump into a streak that trails behind.
 *
 * Lee & Gammie 2020 (arXiv:2011.07151) describe the brightness of such a disc by a random field that goes
 * with the gas: streaks at 20° to the circles, sizes in proportion to the radius, fading in about an orbit.
 * They put in the tilt by hand. Here clumps are born round and the disc's own turning does the rest, which
 * gives nearly the same tilt (see `streakTilt`), and every piece of gas keeps its place in the pattern.
 *
 * The field is a sum of many clumps at random places and times ("sparse convolution", Lewis 1989). This is the CPU's
 * copy of src/bh/wgsl/streaks.wgsl, for the tests, and what the shader needs from outside.
 */
import { seeded } from "../math/random";
import { horizon, isco, keplerOmega } from "./kerr";
import { SEAM, plungeVelocity } from "./plunge";

/** Clumps born one after the other that share a place at any time. */
export const STREAK_LAYERS = 3;
/** After this time (M) the pattern repeats without a seam, so the shader's clock stays small. */
export const STREAK_REPEAT = 65536;
/**
 * The field stays between −STREAK_LIMIT and STREAK_LIMIT. Without a limit a few tiny, very hot spots
 * would give off most of a strongly varying disc's heat, and the rest would be dark.
 */
export const STREAK_LIMIT = 2.442;
/** What makes the limited sum of all clumps a field of variance 1. */
export const STREAK_SCALE = 0.5 / Math.sqrt(streakSpread());

/** How strong a clump is at the share x of its life of one orbit: soon at its peak, then slowly gone. */
export const streakLife = (x: number): number => x * (1 - x) ** 3;
/** How strong it is off its middle, q being the square of the distance against its radius. */
export const streakShape = (q: number): number => Math.max(1 - q, 0) ** 3;

/**
 * Mean square of the unscaled sum. A clump of random strength in −1..1 has 1/3, its shape π/7 cells,
 * its life 1/252, and STREAK_LAYERS of them overlap.
 */
function streakSpread(): number {
  return ((1 / 3) * (Math.PI / 7) * STREAK_LAYERS) / 252;
}

/** Three random numbers in 0..1 for three integers: "pcg3d" of Jarzynski & Olano 2020. */
export function pcg3(x: number, y: number, z: number): [number, number, number] {
  const v = [x, y, z].map((n) => (Math.imul(n, 1664525) + 1013904223) | 0);
  const mix = () => {
    v[0] = (v[0] + Math.imul(v[1], v[2])) | 0;
    v[1] = (v[1] + Math.imul(v[2], v[0])) | 0;
    v[2] = (v[2] + Math.imul(v[0], v[1])) | 0;
  };
  mix();
  for (let i = 0; i < 3; i++) v[i] ^= v[i] >>> 16;
  mix();
  return v.map((n) => (n >>> 0) / 2 ** 32) as [number, number, number];
}

const mod = (n: number, m: number): number => ((n % m) + m) % m;

/**
 * The field at radius r, Kerr–Schild angle and time: mean 0, variance 1. `around` clumps fit side by
 * side round the disc.
 */
export function streakField(
  a: number,
  around: number,
  r: number,
  angle: number,
  time: number,
): number {
  const size = (2 * Math.PI) / around;
  const x = Math.log(r) / size;
  let sum = 0;
  for (let ring = Math.floor(x) - 1; ring <= Math.floor(x) + 1; ring++) {
    const orbit = (2 * Math.PI) / keplerOmega(a, Math.exp((ring + 0.5) * size));
    const births = Math.round((STREAK_REPEAT * STREAK_LAYERS) / orbit);
    const pause = STREAK_REPEAT / births;
    // Rings don't breathe together.
    const beat = time / pause + pcg3(ring, 0, -1)[0];
    for (let layer = 0; layer < STREAK_LAYERS; layer++) {
      const born = Math.floor(beat) - layer;
      const age = beat - born;
      // Back to where this gas was when the clump was born: there the clump is round.
      const y = (angle - keplerOmega(a, r) * age * pause) / size;
      for (let cell = Math.floor(y) - 1; cell <= Math.floor(y) + 1; cell++) {
        const [u, v, strength] = pcg3(ring, mod(cell, around), mod(born, births));
        const q = (x - ring - u) ** 2 + (y - cell - v) ** 2;
        sum += (2 * strength - 1) * streakLife(age / STREAK_LAYERS) * streakShape(q);
      }
    }
  }
  return STREAK_LIMIT * Math.tanh(sum * STREAK_SCALE);
}

/** The field at places and times all over the disc, for its statistics. They depend on no knob. */
let samples: number[] | undefined;
function sampled(): number[] {
  const random = seeded(2011);
  return (samples ??= Array.from({ length: 8000 }, () =>
    streakField(0, 42, 6 * Math.exp(random()), 2 * Math.PI * random(), STREAK_REPEAT * random()),
  ));
}

/**
 * ln⟨exp(s f)⟩ of the field f. The disc's heat goes as T⁴ and ln T varies with f, so with s = 4 times
 * how strongly, this says by how much 4 ln T has to be lowered for the disc to give off what it should.
 */
export function streakExcess(s: number): number {
  const all = sampled();
  return Math.log(all.reduce((sum, f) => sum + Math.exp(s * f), 0) / all.length);
}

/**
 * The angle (rad) between a clump's long axis and the circle, and how many times longer than wide it is,
 * at the share x of its life far from the hole. Shear turns a circle into an ellipse.
 */
export function streakTilt(x: number): { tilt: number; ratio: number } {
  const shear = 1.5 * 2 * Math.PI * x;
  return {
    tilt: 0.5 * Math.atan2(2, shear),
    ratio: ((shear + Math.hypot(shear, 2)) / 2) ** 2,
  };
}

/** Gas at some radius shows the pattern that it had at radius `r`, at another angle, `time` ago. */
export interface Carried {
  r: number;
  time: number;
  angle: number;
}

/**
 * Where the falling gas takes its pattern over from the disc: at the seam's inner end, as turbulence
 * carries the gas over the edge, or halfway to the horizon if that is further out.
 */
export const takeover = (a: number): number =>
  Math.max(isco(a) * Math.exp(-SEAM), (isco(a) + horizon(a)) / 2);

/**
 * What the gas at these radii (which must grow) carries. Falling gas has no time for new clumps: it
 * keeps those that it had, and pulls them long.
 */
export function carried(a: number, radii: readonly number[]): Carried[] {
  const from = takeover(a);
  let [r, time, angle] = [from, 0, 0];
  const rates = (at: number) => {
    const [t, ur, phi] = plungeVelocity(a, at);
    return [t / ur, phi / ur];
  };
  return [...radii]
    .reverse()
    .map((to) => {
      if (to >= from) return { r: to, time: 0, angle: 0 };
      // Simpson's rule inwards, in steps of at most 0.01 M.
      const n = Math.ceil((r - to) / 0.01);
      const h = (to - r) / n;
      for (let i = 0; i < n; i++) {
        const [p, q, s] = [0, 0.5, 1].map((w) => rates(r + (i + w) * h));
        time += (h / 6) * (p[0] + 4 * q[0] + s[0]);
        angle += (h / 6) * (p[1] + 4 * q[1] + s[1]);
      }
      r = to;
      return { r: from, time, angle };
    })
    .reverse();
}
