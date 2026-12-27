import { describe, expect, it } from "vitest";
import { blackbodyRgb } from "../../bh/blackbody";
import {
  ELECTRON,
  FLOW_RADIUS,
  criticalFrequency,
  flowDensity,
  flowHeight,
  flowTable,
  flowVelocity,
  flowMotion,
  synchrotronRgb,
  thermalSynchrotron,
} from "../../bh/flow";
import { JET_P } from "../../bh/jet";
import { circularVelocity, field, horizon, isco, rk4, type State } from "../../bh/kerr";
import { discHeat, plungeVelocity } from "../../bh/plunge";
import { carried, streakExcess, streakField } from "../../bh/streaks";
import { hasGpu } from "../../testing/gpu";
import { cameraRays, generalTracer, onGpu, probeShader, simAt } from "./gpu-probe";
import { flowOf, spinOf, streaksOn } from "./parts";
import { clumpsAround, discRadii } from "./scene";
import type { BhSim } from "./sim";

/** As on the screen, where 1 is white. */
const shown = (x: number) => 1 - Math.exp(-x);

function compare(shader: Float32Array, exact: number[][]) {
  const off = exact.flatMap((c, i) =>
    c.map((x, n) => Math.abs(shown(x) - shown(shader[4 * i + n]))),
  );
  return { mean: off.reduce((t, x) => t + x, 0) / off.length, worst: Math.max(...off) };
}

/** Follows a ray in tiny steps until `visit` says stop, or it ends. */
function follow(
  a: number,
  ray: State,
  fine: number,
  visit: (s: State, next: State, h: number) => boolean,
): void {
  const inside = field(a, ray[1], ray[2], ray[3]).r < horizon(a);
  // Light that ran along the horizon on the inside never comes from outside it.
  const l = ray[1] * ray[6] - ray[2] * ray[5];
  const kept = inside && ray[4] * (horizon(a) ** 2 + a * a) + a * l <= 0;
  let s = ray;
  for (let step = 0; step < 20000; step++) {
    const { r } = field(a, s[1], s[2], s[3]);
    if ((!inside && r < horizon(a) * 1.01) || r < 0.5 || r > 150) return;
    if (kept && r > horizon(a) * 0.999) return;
    // Rays that run along the horizon get ever faster in these coordinates.
    const fast = Math.max(1, Math.hypot(s[5], s[6], s[7]) / 10);
    const h = (fine * r * Math.min(1, Math.abs(r - horizon(a)) + 0.1)) / fast;
    const next = rk4(a, s, h);
    if (visit(s, next, h)) return;
    s = next;
  }
}

/** The thin disc and the falling gas, by hand: colour at the first meeting with the equator. Its time counts for streaks. */
function discByHand(sim: BhSim, streaks = false): number[][] {
  const a = spinOf(sim.k);
  const [inner, outer] = discRadii(sim.k);
  const edge = isco(a);
  const pull = sim.k.discPull / 100;
  let peak = 0;
  for (let r = edge; r < 6 * edge; r += 0.003) peak = Math.max(peak, discHeat(a, r, pull));
  const [red, green, blue] = blackbodyRgb(sim.k.discT);
  const gain = sim.k.discGain / (0.2126 * red + 0.7152 * green + 0.0722 * blue);
  return cameraRays(sim).map((ray) => {
    let colour = [0, 0, 0];
    follow(a, ray, 0.01, (s, next) => {
      if (s[3] * next[3] >= 0) return false;
      const w = s[3] / (s[3] - next[3]);
      const [, x, y, , pt, px, py, pz] = s.map((v, i) => v + w * (next[i] - v));
      const r = Math.sqrt(x * x + y * y - a * a);
      if (r < inner || r > outer) return false;
      let u = [...circularVelocity(a, x, y)];
      if (r < edge) {
        const [t, ur, up] = plungeVelocity(a, r);
        const s2 = r * r + a * a;
        u = [t, (ur * (r * x + a * y)) / s2 - up * y, (ur * (r * y - a * x)) / s2 + up * x, 0];
      }
      const e = pt * u[0] + px * u[1] + py * u[2];
      let t = (sim.k.discT * discHeat(a, r, pull)) / peak;
      if (streaks && streaksOn(sim.k)) {
        const change = Math.LN10 * sim.k.discStreakContrast;
        const time = s[0] + w * (next[0] - s[0]);
        const angle = Math.atan2(y, x) - Math.atan2(a, r);
        const [from] = carried(a, [r]);
        const at = [from.r, angle - from.angle, time - from.time] as const;
        const field = streakField(a, clumpsAround(sim.k), ...at);
        t *= Math.exp(change * field - streakExcess(4 * change) / 4);
      }
      const limb = 0.5 + 0.75 * Math.min(Math.abs(pz) / e, 1);
      colour = blackbodyRgb(t / e).map((c) => Math.max(c, 0) * gain * limb);
      return true;
    });
    return colour;
  });
}

/**
 * How much the thick flow absorbs per M at the wavelengths (cm), by Kirchhoff's law with Planck's full
 * formula, at a density n against that at 5 M and for light that the gas sees with 1/g of the energy.
 */
function absorption(sim: BhSim, r: number, n: number, g: number, waves: readonly number[]) {
  const a = spinOf(sim.k);
  const flow = flowOf(sim.k);
  const [c, planck, boltzmann, charge, proton] = [
    2.998e10, 6.626e-27, 1.3807e-16, 4.8032e-10, 1.6726e-24,
  ];
  const mass = 1.477e6; // G M / c² of 10 Suns, cm
  const width = flowHeight(FLOW_RADIUS, flow) * Math.sqrt(Math.PI / 2);
  const area = (2 * Math.PI) ** 1.5 * width * (FLOW_RADIUS * mass) ** 2;
  const falling = flow.feeding * 1.4e19;
  const electrons = (n * falling) / (area * -flowMotion(a, FLOW_RADIUS, flow).ur * c * proton);
  const t = sim.k.flowT * 1e9 * (r / FLOW_RADIUS) ** -0.84;
  const theta = t / ELECTRON;
  return waves.map((wave) => {
    const nu = c / wave / g;
    const light =
      ((electrons * charge ** 2 * nu) / (2 * Math.sqrt(3) * c * theta ** 2)) *
      thermalSynchrotron(nu / criticalFrequency(a, r, sim.k.flowT * 1e9, flow));
    const black = (2 * planck * nu ** 3) / c ** 2 / Math.expm1((planck * nu) / (boltzmann * t));
    return (light / black) * mass;
  });
}

/**
 * The thick flow, by hand: the sum of what every tiny step adds and lets through, without the shader's
 * tables. Light and, last, the share of the sky's light that gets through it all.
 */
function flowByHand(sim: BhSim): { light: number[][]; through: number[][] } {
  const a = spinOf(sim.k);
  const rp = horizon(a);
  const hot = sim.k.flowT * 1e9;
  // The table's scale, from one of its rows.
  const flow = flowOf(sim.k);
  const table = flowTable(a, hot, flow);
  const r0 = 1.003 * rp * Math.pow(80 / (1.003 * rp), 100 / 255);
  const scale = table[8 * 100 + 4] / (flowDensity(a, r0, flow) * r0 ** 1.68);
  const through: number[][] = [];
  const light = cameraRays(sim).map((ray) => {
    const sum = [0, 0, 0];
    const clear = [1, 1, 1];
    let last = 0;
    follow(a, ray, sim.k.flowFeeding > -6 ? 0.01 : 0.02, (s, next, h) => {
      last = Math.hypot(next[1], next[2], next[3]);
      const [, x, y, z, pt, px, py, pz] = s;
      const { r, l } = field(a, x, y, z);
      if (r < rp * 1.004 || r > 79) return false;
      const c = z / r;
      const wall = Math.sqrt((r / rp) ** JET_P * (1 - Math.abs(c))) - 1;
      const w = Math.min(Math.max(wall / 0.3, 0), 1);
      const width = flowHeight(r, flow) * Math.sqrt(Math.PI / 2);
      const [ut, ur, up] = flowVelocity(a, r, c, flow);
      const lz = x * py - y * px;
      const kr =
        l[0] * px + l[1] * py + l[2] * pz + (2 * r * pt + a * lz) / (r * r - 2 * r + a * a);
      const g = 1 / (pt * ut + kr * ur + lz * up);
      const n = flowDensity(a, r, flow) * Math.exp(-0.5 * (c / width) ** 2) * w * w * (3 - 2 * w);
      if (n === 0) return false;
      const light = scale * n * r ** 1.68 * g * h * sim.k.flowGain;
      const depths = absorption(sim, r, n, g, [610e-7, 550e-7, 465e-7]).map((d) => (d * h) / g);
      synchrotronRgb(g * criticalFrequency(a, r, hot, flow)).forEach((v, i) => {
        sum[i] += v * light * clear[i] * Math.exp(-0.5 * depths[i]);
        clear[i] *= Math.exp(-depths[i]);
      });
      return false;
    });
    through.push(last > 79 ? clear : [0, 0, 0]);
    return sum;
  });
  return { light, through };
}

const thin = probeShader([], "seen.c * select(1.0, 0.0, any(seen.d != vec3f(0.0)))");
const binet = probeShader(
  ["SCHWARZSCHILD"],
  "seen.c * select(1.0, 0.0, any(seen.d != vec3f(0.0)))",
);
// Without a footprint, as single rays have no neighbours.
const LIT =
  "streaky_light(vec3f(0.0), vec3f(0.0)) * select(0.0, 1.0, disc_spot.t > 0.0) + 0.0 * seen.c";
const streaky = probeShader(["STREAKS"], LIT);
const streakyBinet = probeShader(["SCHWARZSCHILD", "STREAKS"], LIT);
const thick = probeShader(["FLOW"], "haze * P.flow.x + 0.0 * seen.c.x");
const HAZE = "vec4f(haze * P.flow.x";

describe.runIf(hasGpu)("black hole: light without bending", () => {
  it("is a number for every ray, also inside the ergosphere", async () => {
    for (const [code, knobs] of [
      [thin, {}],
      [thick, { discKind: "thick" }],
    ] as const) {
      const sim = simAt(1.6, 1.4, { bending: false, fov: 110, ...knobs });
      const light = await onGpu(sim, code);
      expect(light.every(Number.isFinite)).toBe(true);
      expect(Math.max(...light.filter((_, i) => i % 4 < 3))).toBeGreaterThan(0.1);
    }
  });
});

describe.runIf(hasGpu)("black hole: gas in the shader, against a brute-force trace", () => {
  for (const [name, r, degrees, spin, code] of [
    ["without spin", 12, 60, 0, binet],
    ["without spin, by the general tracer", 12, 60, 0, generalTracer(thin)],
    ["with spin", 8, 50, 0.5, thin],
    ["with a fast spin", 6, 60, 0.94, thin],
    ["with spin, by the general tracer", 8, 50, 0.5, generalTracer(thin)],
    ["from inside the horizon", 1.5, 50, 0.5, thin],
    ["from inside the ergosphere", 1.6, 80, 0.94, thin],
    ["from close to a hole that spins as fast as it gets", 1.4, 75, 0.998, thin],
  ] as const)
    it(`the thin disc with its falling gas, ${name}`, async () => {
      const sim = simAt(r, (degrees * Math.PI) / 180, { spin, discPull: 5, fov: 60 });
      const exact = discByHand(sim);
      expect(Math.max(...exact.flat())).toBeGreaterThan(0.1);
      const { mean, worst } = compare(await onGpu(sim, code), exact);
      expect(mean).toBeLessThan(0.002);
      // From inside, the shader gives up on one dim ray of the 144, which should be 2 % of white.
      expect(worst).toBeLessThan(name === "from inside the horizon" ? 0.022 : 0.02);
    });

  for (const [name, r, degrees, spin, code] of [
    ["without spin", 12, 60, 0, streakyBinet],
    ["without spin, by the general tracer", 12, 60, 0, generalTracer(streaky)],
    ["with spin", 8, 50, 0.5, streaky],
    ["with a fast spin, from far away", 40, 75, 0.94, streaky],
    ["with spin, by the general tracer", 8, 50, 0.5, generalTracer(streaky)],
    ["from inside the horizon", 1.5, 50, 0.5, streaky],
  ] as const)
    it(`the streaks of the thin disc, at the time their light left, ${name}`, async () => {
      const knobs = { spin, discPull: 5, discStreakSize: 20, fov: r > 20 ? 45 : 60 };
      const sim = simAt(r, (degrees * Math.PI) / 180, knobs);
      const exact = discByHand(sim, true);
      const without = compare(Float32Array.from(discByHand(sim).flatMap((c) => [...c, 1])), exact);
      const { mean, worst } = compare(await onGpu(sim, code), exact);
      // They matter in this picture, far more than the errors do.
      expect(without.mean).toBeGreaterThan(0.005);
      expect(mean).toBeLessThan(0.1 * without.mean);
      expect(worst).toBeLessThan(0.1);
    });

  for (const [name, r, degrees, spin, code, knobs] of [
    ["from the side", 30, 80, 0.94, thick],
    ["from above", 30, 20, 0.94, thick],
    ["without spin", 30, 60, 0, thick],
    ["from within", 8, 85, 0.5, thick],
    ["by the general tracer", 10, 60, 0.94, generalTracer(thick)],
    ["from inside the horizon", 1.5, 60, 0.5, thick],
    ["from inside the ergosphere", 1.6, 80, 0.94, thick],
    ["thin and falling fast", 30, 80, 0.94, thick, { flowHeight: 10, flowInfall: 50 }],
    ["as thick as it gets", 30, 80, 0.94, thick, { flowHeight: 50, flowInfall: 5 }],
    ["fed ten times less", 30, 80, 0.94, thick, { flowFeeding: -7 }],
    ["fed ten times as fast", 30, 80, 0.94, thick, { flowFeeding: -5 }],
    ["fed ten times as fast, from above", 30, 20, 0.94, thick, { flowFeeding: -5 }],
    ["fed as fast as it gets", 30, 80, 0.94, thick, { flowFeeding: -4 }],
    ["fed as fast as it gets, from within", 8, 85, 0.5, thick, { flowFeeding: -4 }],
    ["fed fast, by the general tracer", 10, 60, 0.94, generalTracer(thick), { flowFeeding: -5 }],
  ] as const)
    it(`the thick flow, ${name}`, async () => {
      const sim = simAt(r, (degrees * Math.PI) / 180, {
        spin,
        discKind: "thick",
        ...knobs,
        fov: r < 2 ? 110 : 40,
      });
      const exact = flowByHand(sim);
      const limit = r < 2 ? 0.008 : 0.004;
      expect(Math.max(...exact.light.flat())).toBeGreaterThan(0.1);
      const { mean, worst } = compare(await onGpu(sim, code), exact.light);
      expect(mean).toBeLessThan(limit);
      expect(worst).toBeLessThan(0.03);
      // What it lets through of the sky's light. (From inside, the shader gives up on a ray of the 144.)
      if (r < 2) return;
      const shares = await onGpu(
        sim,
        code.replace(HAZE, "vec4f(clear * select(0.0, 1.0, any(seen.d != vec3f(0.0)))"),
      );
      const off = exact.through.flatMap((c, i) => c.map((x, n) => Math.abs(x - shares[4 * i + n])));
      expect(Math.max(...off)).toBeLessThan(0.03);
    });
});
