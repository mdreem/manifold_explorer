/** Helpers for tests that ask the black hole's shader for the light of single rays. */
import { blackbodyTable } from "../../bh/blackbody";
import { synchrotronTable } from "../../bh/flow";
import { jetTable } from "../../bh/jet";
import { knotTable } from "../../bh/knots";
import { type State, field, lower, metric } from "../../bh/kerr";
import { kerrShader } from "../../bh/shaders";
import { IDLE_INPUT } from "../../shell/case-host";
import { defaultsOf } from "../../shell/knobs";
import { compute, createBuffer } from "../../testing/gpu";
import { BH_KNOBS, type BhKnobs } from "./knobs";
import { flowGas, spinOf } from "./parts";
import { UNIFORMS, discTable, writeUniforms } from "./scene";
import { BhSim } from "./sim";

/** Rays per side of the picture. */
export const RAYS = 12;

/**
 * The shader with these overrides switched on, asked for a vec3f per ray on a grid over the picture.
 * `light` is WGSL that may use the ray's end `seen` and what it collected.
 */
export function probeShader(overrides: readonly string[], light: string): string {
  let code = kerrShader;
  for (const name of overrides)
    code = code.replace(`override ${name}: bool = false`, `override ${name}: bool = true`);
  return `${code}
@group(0) @binding(9) var<storage, read_write> result: array<vec4f>;
@compute @workgroup_size(1)
fn probe(@builtin(global_invocation_id) id: vec3u) {
  for (var i = 0u; i < ${RAYS}u; i++) {
    let at = (vec2f(f32(i), f32(id.x)) + 0.5) / ${RAYS}.0 * 2.0 - 1.0;
    let dir = normalize(vec3f(at.x / P.proj.x, at.y / P.proj.y, -1.0));
    let k = -P.e0 + dir.x * P.e1 + dir.y * P.e2 + dir.z * P.e3;
    glow = vec3f(0.0);
    clear = vec3f(1.0);
    haze = vec3f(0.0);
    ray_time = 0.0;
    disc_spot.t = 0.0;
    let seen = trace(P.pos.xyz, lower(k, kerr_field(P.pos.xyz, P.pos.w)));
    result[id.x * ${RAYS}u + i] = vec4f(${light}, 1.0);
  }
}`;
}

/** The probe with the general tracer, which the app uses only close to and inside the horizon. */
export const generalTracer = (code: string): string =>
  code
    .replace("bl_radius(x, a) > 1.05 * rh", "bl_radius(x, a) > 1e9")
    .replace("dot(x, x) > 2.05 * 2.05", "dot(x, x) > 1e18");

/**
 * A ship at radius r that looks at the hole, this far (radians) from the axis. It hovers, or, where
 * nothing can, it rests in the Kerr–Schild time slices. `round` turns ship and view round the axis, and `axes`
 * (right, up, back) make it look elsewhere.
 */
export function simAt(
  r: number,
  angle: number,
  some: Partial<BhKnobs>,
  round = 0,
  axes?: readonly (readonly number[])[],
): BhSim {
  const sim = new BhSim();
  const k = { ...defaultsOf(BH_KNOBS), spin: 0.94, ...some };
  sim.update(0, IDLE_INPUT, k);
  const [s, c] = [Math.sin(angle), Math.cos(angle)];
  const [sr, cr] = [Math.sin(round), Math.cos(round)];
  const turned = ([p, q, z]: readonly number[]) => [p * cr - q * sr, p * sr + q * cr, z];
  const at = turned([Math.sqrt(r * r + k.spin * k.spin) * s, 0, r * c]) as [number, number, number];
  const { f, l } = field(k.spin, ...at);
  const w = Math.sqrt(1 + f);
  const u =
    f < 1
      ? [1 / Math.sqrt(1 - f), 0, 0, 0]
      : [w, (-f * l[0]) / w, (-f * l[1]) / w, (-f * l[2]) / w];
  const p = lower(metric(k.spin, ...at), u);
  const view = axes ?? [
    [0, 1, 0],
    [-c, 0, s],
    [s, 0, c],
  ];
  const pose = [0, ...at, ...p, ...view.flatMap(turned), f < 0.92 ? 0 : 1];
  if (!sim.setPose(pose.map((v) => v.toPrecision(12)).join("_"))) throw new Error("bad pose");
  return sim;
}

/** What the shader answers, a vec4 per ray, row by row. */
export async function onGpu(sim: BhSim, code: string): Promise<Float32Array> {
  const data = new Float32Array(UNIFORMS);
  writeUniforms(data, sim, 100, 100);
  const out = await createBuffer(RAYS * RAYS * 16, "storage");
  const a = spinOf(sim.k);
  const table = async (t: Float32Array) => createBuffer(Float32Array.from(t), "storage");
  return compute(
    [
      {
        code,
        entryPoint: "probe",
        workgroups: RAYS,
        bindings: {
          0: await createBuffer(data, "uniform"),
          1: await table(blackbodyTable()),
          2: await table(discTable(sim.k)),
          3: await table(
            a > 0 ? jetTable(a, sim.k.jetGamma, Number(sim.k.jetReach)) : new Float32Array(24),
          ),
          4: await table(flowGas(sim.k)),
          5: await table(synchrotronTable()),
          6: await table(knotTable()),
          9: out,
        },
      },
    ],
    out,
  );
}

/** The same rays for the CPU, as starting points of the general equations of motion. */
export function cameraRays(sim: BhSim): State[] {
  const [e0, e1, e2, e3] = sim.cameraFrame();
  const fy = 1 / Math.tan((sim.k.fov * Math.PI) / 360);
  const at = sim.state.slice(1, 4);
  const g = metric(spinOf(sim.k), at[0], at[1], at[2]);
  return Array.from({ length: RAYS * RAYS }, (_, n) => {
    const [x, y] = [n % RAYS, Math.floor(n / RAYS)].map((i) => (((i + 0.5) / RAYS) * 2 - 1) / fy);
    const d = Math.hypot(x, y, 1);
    const k = [0, 1, 2, 3].map((m) => -e0[m] + (x * e1[m] + y * e2[m] - e3[m]) / d);
    return Float64Array.from([0, ...at, ...lower(g, k)]);
  });
}
