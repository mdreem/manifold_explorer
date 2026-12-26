import { describe, expect, it } from "vitest";
import { blackbodyRgb } from "../../bh/blackbody";
import {
  criticalFrequency,
  flowDensity,
  flowHeight,
  flowTable,
  flowVelocity,
  synchrotronRgb,
} from "../../bh/flow";
import { JET_P } from "../../bh/jet";
import { circularVelocity, field, horizon, isco, rk4, type State } from "../../bh/kerr";
import { discHeat, plungeVelocity } from "../../bh/plunge";
import { hasGpu } from "../../testing/gpu";
import { cameraRays, generalTracer, onGpu, probeShader, simAt } from "./gpu-probe";
import { discRadii, flowOf } from "./scene";
import { type BhSim, spinOf } from "./sim";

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
  // Light of positive energy only, as in the shader.
  if (ray[4] <= 0) return;
  let s = ray;
  for (let step = 0; step < 20000; step++) {
    const { r } = field(a, s[1], s[2], s[3]);
    if ((!inside && r < horizon(a) * 1.01) || r < 0.5 || r > 150) return;
    const h = fine * r * Math.min(1, Math.abs(r - horizon(a)) + 0.1);
    const next = rk4(a, s, h);
    if (visit(s, next, h)) return;
    s = next;
  }
}

/** The thin disc and the falling gas, by hand: colour at the first meeting with the equator. */
function discByHand(sim: BhSim): number[][] {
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
      const t = (sim.k.discT * discHeat(a, r, pull)) / peak;
      const limb = 0.5 + 0.75 * Math.min(Math.abs(pz) / e, 1);
      colour = blackbodyRgb(t / e).map((c) => Math.max(c, 0) * gain * limb);
      return true;
    });
    return colour;
  });
}

/** The thick flow, by hand: the sum of what every tiny step adds, without the shader's tables. */
function flowByHand(sim: BhSim): number[][] {
  const a = spinOf(sim.k);
  const rp = horizon(a);
  const hot = sim.k.flowT * 1e9;
  // The table's scale, from one of its rows.
  const flow = flowOf(sim.k);
  const table = flowTable(a, hot, flow);
  const r0 = 1.003 * rp * Math.pow(80 / (1.003 * rp), 100 / 255);
  const scale = table[8 * 100 + 4] / (flowDensity(a, r0, flow) * r0 ** 1.68);
  return cameraRays(sim).map((ray) => {
    const sum = [0, 0, 0];
    follow(a, ray, 0.02, (s, _next, h) => {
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
      const n = scale * flowDensity(a, r, flow) * r ** 1.68 * Math.exp(-0.5 * (c / width) ** 2);
      const light = n * w * w * (3 - 2 * w) * g * h * sim.k.flowGain;
      if (light > 0)
        synchrotronRgb(g * criticalFrequency(a, r, hot, flow)).forEach(
          (v, i) => (sum[i] += v * light),
        );
      return false;
    });
    return sum;
  });
}

const thin = probeShader([], "seen.c * select(1.0, 0.0, any(seen.d != vec3f(0.0)))");
const binet = probeShader(
  ["SCHWARZSCHILD"],
  "seen.c * select(1.0, 0.0, any(seen.d != vec3f(0.0)))",
);
const thick = probeShader(["FLOW"], "haze * P.flow.x + 0.0 * seen.c.x");

describe.runIf(hasGpu)("black hole: gas in the shader, against a brute-force trace", () => {
  for (const [name, r, degrees, spin, code] of [
    ["without spin", 12, 60, 0, binet],
    ["without spin, by the general tracer", 12, 60, 0, generalTracer(thin)],
    ["with spin", 8, 50, 0.5, thin],
    ["with a fast spin", 6, 60, 0.94, thin],
    ["with spin, by the general tracer", 8, 50, 0.5, generalTracer(thin)],
    ["from inside the horizon", 1.5, 50, 0.5, thin],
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

  for (const [name, r, degrees, spin, code, knobs] of [
    ["from the side", 30, 80, 0.94, thick],
    ["from above", 30, 20, 0.94, thick],
    ["without spin", 30, 60, 0, thick],
    ["from within", 8, 85, 0.5, thick],
    ["by the general tracer", 10, 60, 0.94, generalTracer(thick)],
    ["from inside the horizon", 1.5, 60, 0.5, thick],
    ["thin and falling fast", 30, 80, 0.94, thick, { flowHeight: 10, flowInfall: 50 }],
    ["as thick as it gets", 30, 80, 0.94, thick, { flowHeight: 50, flowInfall: 5 }],
  ] as const)
    it(`the thick flow, ${name}`, async () => {
      const sim = simAt(r, (degrees * Math.PI) / 180, {
        spin,
        discKind: "thick",
        ...knobs,
        fov: r < 2 ? 110 : 40,
      });
      const exact = flowByHand(sim);
      expect(Math.max(...exact.flat())).toBeGreaterThan(0.1);
      const { mean, worst } = compare(await onGpu(sim, code), exact);
      expect(mean).toBeLessThan(r < 2 ? 0.008 : 0.004);
      expect(worst).toBeLessThan(0.03);
    });
});
