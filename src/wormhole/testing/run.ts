import { compute, createBuffer } from "../../testing/gpu";
import { resolveIncludes } from "../../shell/wgsl/include";
import type { Shape } from "../geometry";
import { PARAMS_LENGTH, TABLE_STRIDE, packParams } from "../params";
import { buildShader, snippets } from "../shaders";
import type { Ball } from "./ball";
import probe from "./probe.wgsl?raw";

/** A camera at ℓ = l in direction n = x, as the case sets one up. */
export interface Setup {
  shape: Shape;
  l: number;
  /** Rays in the table and their step scale; the knobs' defaults if left out. */
  tableSize?: number;
  stepScale?: number;
  object?: Ball;
}

export const TABLE_SIZE = 2048;

/** Repeatable, evenly spread points in [0, 1)². */
export const spread = (i: number): [number, number] => [
  (0.5 + i * 0.7548776662466927) % 1,
  (0.5 + i * 0.5698402909980532) % 1,
];

async function build(setup: Setup) {
  const tableSize = setup.tableSize ?? TABLE_SIZE;
  const data = new Float32Array(PARAMS_LENGTH);
  packParams(data, {
    shape: setup.shape,
    l: setup.l,
    n: [1, 0, 0],
    frame: [
      [0, 0, 0, 1],
      [0, 1, 0, 0],
      [0, 0, 1, 0],
      [1, 0, 0, 0],
    ],
    fx: 1,
    fy: 1,
    pixel: 1e-3,
    time: 0,
    tableSize,
    stepScale: setup.stepScale ?? 0.02,
    grid: false,
    exposure: 1,
    doppler: true,
    object: setup.object,
  });
  const params = await createBuffer(data, "uniform");
  const table = await createBuffer(tableSize * TABLE_STRIDE, "storage");
  const pass = {
    code: buildShader,
    entryPoint: "build",
    bindings: { 0: params, 1: table },
    workgroups: Math.ceil(tableSize / 64),
  };
  return { params, table, pass };
}

/** The table's sky angles and sides, as the shipped compute shader fills them. */
export async function buildTable(setup: Setup): Promise<{ angle: number; side: number }[]> {
  const { params, table, pass } = await build(setup);
  const raw = await compute([pass], table);
  params.destroy();
  table.destroy();
  const floats = TABLE_STRIDE / 4;
  return Array.from({ length: raw.length / floats }, (_, i) => ({
    angle: raw[floats * i],
    side: raw[floats * i + 1],
  }));
}

export interface Looked {
  angle: number;
  side: number;
  /** On how many passes it goes through the planet or its air. */
  close: number;
  /** The planet's normal where the ray meets it, if it does. */
  normal?: [number, number, number];
}

/**
 * What the view shader finds for rays at α, in the plane turned by ψ about n. Builds the table
 * and reads it with the shipped code.
 */
export async function lookUp(
  setup: Setup,
  rays: { alpha: number; psi: number }[],
): Promise<Looked[]> {
  const { params, table, pass } = await build(setup);
  const input = await createBuffer(
    new Float32Array(rays.flatMap((r) => [r.alpha, r.psi])),
    "storage",
  );
  const output = await createBuffer(rays.length * 32, "storage");
  const read = {
    code: resolveIncludes(probe, snippets),
    entryPoint: "probe",
    bindings: { 0: params, 1: table, 2: input, 3: output },
    workgroups: Math.ceil(rays.length / 64),
  };
  const raw = await compute([pass, read], output);
  for (const b of [params, table, input, output]) b.destroy();
  return rays.map((_, i) => {
    const [angle, side, , close, x, y, z, hit] = raw.subarray(8 * i, 8 * i + 8);
    return { angle, side, close, normal: hit > 0 ? [x, y, z] : undefined };
  });
}
