import { describe, expect, it } from "vitest";
import { blackbodyTable } from "../../bh/blackbody";
import { JET_ALPHA, JET_P, jetTable, wallEmission, wallNorm2, wallPlasma } from "../../bh/jet";
import { type State, field, horizon, lower, metric, rk4 } from "../../bh/kerr";
import { kerrShader } from "../../bh/shaders";
import { IDLE_INPUT } from "../../shell/case-host";
import { defaultsOf } from "../../shell/knobs";
import { compute, createBuffer, hasGpu } from "../../testing/gpu";
import { BH_KNOBS, type BhKnobs } from "./knobs";
import { UNIFORMS, discRadii, discTemperatures, writeUniforms } from "./scene";
import { BhSim } from "./sim";

const RAYS = 12;
const WIDTH = 0.05;

/** The shader with jets, asked for the jets' light alone on a grid of rays over the picture. */
const probe =
  kerrShader.replace("override JETS: bool = false", "override JETS: bool = true") +
  `
@group(0) @binding(9) var<storage, read_write> result: array<f32>;
@compute @workgroup_size(1)
fn probe(@builtin(global_invocation_id) id: vec3u) {
  for (var i = 0u; i < ${RAYS}u; i++) {
    let at = (vec2f(f32(i), f32(id.x)) + 0.5) / ${RAYS}.0 * 2.0 - 1.0;
    let dir = normalize(vec3f(at.x / P.proj.x, at.y / P.proj.y, -1.0));
    let k = -P.e0 + dir.x * P.e1 + dir.y * P.e2 + dir.z * P.e3;
    glow = 0.0;
    let seen = trace(P.pos.xyz, lower(k, kerr_field(P.pos.xyz, P.pos.w)));
    result[id.x * ${RAYS}u + i] = glow + 0.0 * seen.c.x;
  }
}`;

function simAt(r: number, angle: number, some: Partial<BhKnobs>): BhSim {
  const sim = new BhSim();
  const k = { ...defaultsOf(BH_KNOBS), jets: true, spin: 0.94, ...some };
  sim.update(0, IDLE_INPUT, k);
  // A ship that hovers there and looks at the hole.
  const [s, c] = [Math.sin(angle), Math.cos(angle)];
  const x = Math.sqrt(r * r + k.spin * k.spin) * s;
  const z = r * c;
  const { f } = field(k.spin, x, 0, z);
  const p = lower(metric(k.spin, x, 0, z), [1 / Math.sqrt(1 - f), 0, 0, 0]);
  const pose = [0, x, 0, z, ...p, 0, 1, 0, -c, 0, s, s, 0, c, 0];
  if (!sim.setPose(pose.map((v) => v.toPrecision(12)).join("_"))) throw new Error("bad pose");
  return sim;
}

async function onGpu(sim: BhSim, code: string): Promise<Float32Array> {
  const data = new Float32Array(UNIFORMS);
  writeUniforms(data, sim, 100, 100);
  const out = await createBuffer(RAYS * RAYS * 4, "storage");
  return compute(
    [
      {
        code,
        entryPoint: "probe",
        workgroups: RAYS,
        bindings: {
          0: await createBuffer(data, "uniform"),
          1: await createBuffer(Float32Array.from(blackbodyTable()), "storage"),
          2: await createBuffer(discTemperatures(sim.k), "storage"),
          3: await createBuffer(jetTable(sim.k.spin, sim.k.jetGamma), "storage"),
          9: out,
        },
      },
    ],
    out,
  );
}

/**
 * The same light by brute force: tiny steps of the general equations of motion, and the sum of what
 * every step adds. No table, no constants of motion, no integral in closed form.
 */
function byHand(sim: BhSim): number[] {
  const a = sim.k.spin;
  const plasma = wallPlasma(a, sim.k.jetGamma);
  const light = wallEmission(a, plasma);
  const rp = horizon(a);
  const [inner, outer] = discRadii(sim.k);
  const [e0, e1, e2, e3] = sim.cameraFrame();
  const fy = 1 / Math.tan((sim.k.fov * Math.PI) / 360);
  const at = sim.state.slice(1, 4);
  const g = metric(a, at[0], at[1], at[2]);
  const out: number[] = [];
  for (let j = 0; j < RAYS; j++)
    for (let i = 0; i < RAYS; i++) {
      const ndc = [i, j].map((n) => ((n + 0.5) / RAYS) * 2 - 1);
      const d = [ndc[0] / fy, ndc[1] / fy, -1];
      const n = Math.hypot(...d);
      const k = [0, 1, 2, 3].map((m) => -e0[m] + (d[0] * e1[m] + d[1] * e2[m] + d[2] * e3[m]) / n);
      let s: State = Float64Array.from([0, ...at, ...lower(g, k)]);
      let sum = 0;
      for (let step = 0; step < 6000; step++) {
        const [, x, y, z, pt, px, py, pz] = s;
        const { r, l } = field(a, x, y, z);
        if (r < rp * 1.01 || r > 440) break;
        const cos = z / r;
        const sin2 = (x * x + y * y) / (r * r + a * a);
        const offset = Math.sqrt(Math.pow(r / rp, JET_P) * (sin2 / (1 + Math.abs(cos)))) - 1;
        // Finer where the ray is near the wall.
        const h = r * Math.min(0.02, 0.004 + 0.05 * Math.abs(offset)) * Math.min(1, r - rp + 0.1);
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
            Math.cosh(offset / WIDTH) ** -2 *
            across ** ((1 + JET_ALPHA) / 2) *
            energy ** (-2 - JET_ALPHA);
        }
        const next = rk4(a, s, h);
        if (sim.k.disc && s[3] * next[3] < 0 && r > inner && r < outer) break;
        s = next;
      }
      out.push(sum);
    }
  return out;
}

const metricLength = (a: number, r: number, b: readonly number[]) =>
  Math.sqrt(wallNorm2(a, r, b as [number, number, number, number]));

/** The probe with the general tracer, which the app uses only close to and inside the horizon. */
const general = probe.replace("bl_radius(x, a) > 1.05 * rh", "bl_radius(x, a) > 1e9");

describe.runIf(hasGpu)("black hole: the jets in the shader", () => {
  for (const [name, r, degrees, spin, code, worst] of [
    ["from the side", 60, 82, 0.94, probe, 0.015],
    ["from above, near the wall", 60, 28, 0.94, probe, 0.015],
    ["from inside the jet", 40, 12, 0.94, probe, 0.015],
    ["from close by, with a slower spin", 15, 70, 0.5, probe, 0.015],
    ["with the general tracer", 6, 60, 0.94, general, 0.03],
  ] as const)
    it(`shine as in a brute-force trace, ${name}`, async () => {
      const sim = simAt(r, (degrees * Math.PI) / 180, { spin });
      const shader = await onGpu(sim, code);
      const exact = byHand(sim);
      // As on the screen, where 1 is white.
      const shown = (x: number) => 1 - Math.exp(-x);
      const off = exact.map((x, i) => Math.abs(shown(x) - shown(shader[i])));
      expect(Math.max(...exact)).toBeGreaterThan(0.5);
      expect(off.reduce((t, x) => t + x, 0) / off.length).toBeLessThan(0.002);
      expect(Math.max(...off)).toBeLessThan(worst);
    });

  it("are not there for a hole that hardly spins", async () => {
    const light = await onGpu(simAt(60, 1.4, { spin: 0.01 }), probe);
    expect(Math.max(...light)).toBeLessThan(0.01);
  });
});
