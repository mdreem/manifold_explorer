import { describe, expect, it } from "vitest";
import {
  JET_ALPHA,
  JET_P,
  stagnationRadius,
  wallEmission,
  wallNorm2,
  wallPlasma,
} from "../../bh/jet";
import { type State, field, horizon, rk4 } from "../../bh/kerr";
import { KNOT_COUNT, KNOT_WIDTH, type PathPoint, knots, wallPath } from "../../bh/knots";
import { IDLE_INPUT } from "../../shell/case-host";
import { hasGpu } from "../../testing/gpu";
import { cameraRays, generalTracer, onGpu, probeShader, simAt } from "./gpu-probe";
import type { BhKnobs } from "./knobs";
import { discRadii } from "./scene";
import type { BhSim } from "./sim";

const WIDTH = 0.05;
/** As on the screen, where 1 is white. */
const shown = (x: number) => 1 - Math.exp(-x);
const mean = (xs: ArrayLike<number>) => Array.from(xs).reduce((t, x) => t + x, 0) / xs.length;

/** The shader with jets, asked for the jets' light alone. */
const probe = probeShader(["JETS", "KNOTS"], "vec3f(glow + 0.0 * seen.c.x)");
const jetsAt = (r: number, angle: number, spin: number) =>
  simAt(r, angle, { jets: true, spin, jetKnots: 1 });
/** Knots that are close together and long, so that every picture has some, after a while. */
const knotsAt = (r: number, angle: number, spin: number, more: Partial<BhKnobs> = {}) => {
  const k = { jets: true, spin, jetKnots: 20, jetKnotEvery: 30, jetKnotLength: 12, jetGain: 0.1 };
  const sim = simAt(r, angle, { ...k, ...more });
  if (!sim.falling) sim.update(100, IDLE_INPUT, sim.k);
  return sim;
};
const jetLight = async (sim: BhSim, code: string) =>
  (await onGpu(sim, code)).filter((_, i) => i % 4 === 0);

/** How many times brighter knots make the wall where and when a ray passes (Kerr–Schild). */
function knotsByHand(sim: BhSim): (s: State) => number {
  const { spin: a, jetKnots, jetKnotEvery: every, jetKnotLength, jetGamma } = sim.k;
  if (jetKnots <= 1) return () => 1;
  const far = Math.log(3.5 * Number(sim.k.jetReach));
  const rows = Array.from({ length: 4000 }, (_, i) => Math.exp((i / 3999) * far));
  const path = wallPath(stagnationRadius(a), wallPlasma(a, jetGamma), rows);
  const list = knots();
  const d = Math.sqrt(1 - a * a);
  return ([t, x, y, z]) => {
    const { r } = field(a, x, y, z);
    const row = (Math.log(r) / far) * 3999;
    const [low, high] = [path[Math.floor(row)], path[Math.floor(row) + 1]];
    if (!low?.lit || !high) return 1;
    const between = (key: keyof PathPoint) => low[key] + (row % 1) * (high[key] - low[key]);
    const at = { time: between("time"), angle: between("angle"), lit: between("lit") };
    // To Boyer–Lindquist: dt and dφ differ by 2r/Δ and a/Δ times dr.
    const [p, q] = [1 + d, 1 - d];
    const time = t - (p * Math.log(r - p) - q * Math.log(r - q)) / d;
    const phi = Math.atan2(y, x) - Math.atan2(a, r) - (a / (2 * d)) * Math.log((r - p) / (r - q));
    let sum = 0;
    const reach = 5 + Math.ceil((3 * jetKnotLength) / every);
    const beat = (sim.time + time - at.time) / every;
    for (let n = Math.floor(beat) - reach; n < beat + reach; n++) {
      const knot = list[((n % KNOT_COUNT) + KNOT_COUNT) % KNOT_COUNT][z < 0 ? 1 : 0];
      const late = ((beat - n - knot.shift) * every) / (jetKnotLength / 2);
      const round = (1 - Math.cos(phi - at.angle - knot.angle)) / KNOT_WIDTH ** 2;
      sum += Math.exp(-0.5 * late ** 2 - round);
    }
    return 1 + (jetKnots - 1) * at.lit * sum;
  };
}

/**
 * The same light by brute force: tiny steps of the general equations of motion, and the sum of what
 * every step adds. No table, no constants of motion, no integral in closed form.
 */
function byHand(sim: BhSim): number[] {
  const a = sim.k.spin;
  const plasma = wallPlasma(a, sim.k.jetGamma);
  const reach = Number(sim.k.jetReach);
  const light = wallEmission(a, plasma, reach);
  const rp = horizon(a);
  const knotted = knotsByHand(sim);
  const [inner, outer] = discRadii(sim.k);
  return cameraRays(sim).map((ray) => {
    let s = ray;
    let sum = 0;
    for (let step = 0; step < 60000; step++) {
      const [, x, y, z, pt, px, py, pz] = s;
      const { r, l } = field(a, x, y, z);
      if (r < rp * 1.01 || r > 2.9 * reach) break;
      const cos = z / r;
      const sin2 = (x * x + y * y) / (r * r + a * a);
      const offset = Math.sqrt(Math.pow(r / rp, JET_P) * (sin2 / (1 + Math.abs(cos)))) - 1;
      // Finer where the ray is near the wall, and where the jet is narrow.
      const fine =
        Math.min(0.02, 0.004 + 0.05 * Math.abs(offset)) * Math.min(1, 3 * Math.sqrt(sin2) + 0.05);
      const h = (reach > 150 ? 0.3 : 1) * r * fine * Math.min(1, r - rp + 0.1);
      if (Math.abs(offset) < 8 * WIDTH && r > rp * 1.005) {
        const delta = r * r - 2 * r + a * a;
        const lz = x * py - y * px;
        const w = [r * px + a * py, r * py - a * px, r * pz];
        const along = w[0] * l[0] + w[1] * l[1] + w[2] * l[2];
        const kr = l[0] * px + l[1] * py + l[2] * pz + (2 * r * pt + a * lz) / delta;
        const kth = (-Math.sign(cos) * (w[2] - along * l[2])) / Math.sqrt(sin2);
        const { u, b } = plasma(r);
        const cov = [pt, kr, kth, lz];
        const energy = cov.reduce((t, c, m) => t + c * u[m], 0);
        const kb = cov.reduce((t, c, m) => t + c * b[m], 0);
        const m = metricLength(a, r, b);
        const across = Math.max(1 - (kb / energy / m) ** 2, 0);
        sum +=
          h *
          light(r) *
          knotted(s) *
          Math.cosh(offset / WIDTH) ** -2 *
          across ** ((1 + JET_ALPHA) / 2) *
          energy ** (-2 - JET_ALPHA);
      }
      const next = rk4(a, s, h);
      if (sim.k.disc && s[3] * next[3] < 0 && r > inner && r < outer) break;
      s = next;
    }
    return sum;
  });
}

const metricLength = (a: number, r: number, b: readonly number[]) =>
  Math.sqrt(wallNorm2(a, r, b as [number, number, number, number]));

const general = generalTracer(probe);

/** The view of the whole jet, with knots as long as in Li & Pu 2025. */
const FAR = {
  jetReach: "10000",
  jetKnotEvery: 400,
  jetKnotLength: 200,
  fov: 20,
} as const;
const FARTHER = { ...FAR, jetReach: "100000", jetKnotEvery: 600, jetKnotLength: 600 } as const;

describe.runIf(hasGpu)("black hole: the jets in the shader", () => {
  for (const [name, r, degrees, spin, code, worst] of [
    ["from the side", 60, 82, 0.94, probe, 0.015],
    ["from above, near the wall", 60, 28, 0.94, probe, 0.015],
    ["from inside the jet", 40, 12, 0.94, probe, 0.015],
    ["from close by, with a slower spin", 15, 70, 0.5, probe, 0.015],
    ["with the general tracer", 6, 60, 0.94, general, 0.03],
  ] as const)
    it(`shine as in a brute-force trace, ${name}`, async () => {
      const sim = jetsAt(r, (degrees * Math.PI) / 180, spin);
      const shader = await jetLight(sim, code);
      const exact = byHand(sim);
      const off = exact.map((x, i) => Math.abs(shown(x) - shown(shader[i])));
      expect(Math.max(...exact)).toBeGreaterThan(0.5);
      expect(mean(off)).toBeLessThan(0.002);
      expect(Math.max(...off)).toBeLessThan(worst);
    });

  for (const [name, r, degrees, spin, code, more] of [
    ["from the side", 60, 82, 0.94, probe, {}],
    ["from far away", 200, 60, 0.94, probe, {}],
    ["with a jet that comes at you", 100, 25, 0.94, probe, {}],
    ["from inside the jet", 40, 12, 0.94, probe, {}],
    ["with a slower spin", 40, 70, 0.5, probe, {}],
    ["with knots that overlap", 60, 60, 0.94, probe, { jetKnotLength: 120, jetGain: 0.01 }],
    ["from very far away", 3000, 60, 0.94, probe, FAR],
    ["from very far away, near the axis", 3000, 15, 0.94, probe, FAR],
    ["from ten times as far", 30000, 45, 0.94, probe, FARTHER],
    ["with the general tracer", 15, 60, 0.94, general, {}],
  ] as const)
    it(`carry knots as in a brute-force trace, ${name}`, async () => {
      const sim = knotsAt(r, (degrees * Math.PI) / 180, spin, more);
      // As long an exposure as the view needs, so that the difference is one that would be seen.
      const longer = r > 1000 ? 5 * (r / 300) ** 3 : r === 200 ? 5 : 1;
      const [shader, exact] = [await jetLight(sim, code), byHand(sim)].map((light) =>
        Array.from(light, (x) => x * longer),
      );
      expect(Math.max(...exact)).toBeGreaterThan(r === 200 ? 0.05 : 0.3);
      sim.k = { ...sim.k, jetKnots: 1 };
      const plain = byHand(sim).map((x) => x * longer);
      const off = exact.map((x, i) => Math.abs(shown(x) - shown(shader[i])));
      expect(Math.max(...exact.map((x, i) => x / (plain[i] || 1)))).toBeGreaterThan(3);
      expect(mean(off)).toBeLessThan(0.002);
      // The general tracer takes the light of a whole step at one place.
      expect(Math.max(...off)).toBeLessThan(code === general ? 0.06 : 0.03);
    });

  it("carry the same knots without light bending, which hardly matters out there", async () => {
    const [bent, straight] = await Promise.all(
      [true, false].map((bending) => jetLight(knotsAt(60, 1.43, 0.94, { bending }), probe)),
    );
    expect(mean(bent.map((x, i) => Math.abs(shown(x) - shown(straight[i]))))).toBeLessThan(0.02);
  });

  it("are not there for a hole that hardly spins", async () => {
    const light = await jetLight(jetsAt(60, 1.4, 0.01), probe);
    expect(Math.max(...light)).toBeLessThan(0.01);
  });
});
