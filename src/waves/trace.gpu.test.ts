import { describe, expect, it } from "vitest";
import { resolveIncludes } from "../shell/wgsl/include";
import { compute, createBuffer, hasGpu, shaderErrors } from "../testing/gpu";
import { delay, holesAt, holesTable, medium, trace } from "./medium";
import { massLeft } from "./merger";
import { PARAMS_LENGTH, packParams } from "./params";
import { snippets, viewShader } from "./shaders";
import probe from "./testing/probe.wgsl?raw";
import { type Vec3, polar, shift, strain } from "./wave";

const STEP_SCALE = 0.3;

/** What the shipped shader finds for light that arrives from these directions. */
async function follow(t: number, eye: Vec3, directions: readonly Vec3[], stepScale = STEP_SCALE) {
  const data = new Float32Array(PARAMS_LENGTH);
  const far = Math.hypot(...eye);
  packParams(data, {
    ...{ eye, time: t + delay(far), running: true, polar: polar(eye), strain: strain(t, eye) },
    ...{ axes: [eye, eye, eye], fx: 1, fy: 1, pixel: 1e-3, stepScale, exposure: 1 },
    ...{ far: 1.5 * far, clock: 1 / (1 + medium(eye, holesAt(t), massLeft(t)).u) ** 2 },
    ...{ bending: true, colours: true },
  });
  const params = await createBuffer(data, "uniform");
  const input = await createBuffer(
    new Float32Array(directions.flatMap((q) => [...q, 0])),
    "storage",
  );
  const rows = await createBuffer(holesTable(), "storage");
  const output = await createBuffer(directions.length * 32, "storage");
  const pass = {
    code: resolveIncludes(probe, snippets),
    entryPoint: "probe",
    bindings: { 0: params, 1: input, 2: rows, 3: output },
    workgroups: Math.ceil(directions.length / 64),
  };
  const raw = await compute([pass], output);
  for (const b of [params, input, rows, output]) b.destroy();
  return directions.map((_, i) => {
    const x = raw.subarray(8 * i, 8 * i + 8);
    return {
      from: [x[0], x[1], x[2]] as Vec3,
      frequency: x[3],
      shift: [x[4], x[5], x[6]] as Vec3,
    };
  });
}

const between = (a: Vec3, b: Vec3) => Math.hypot(...a.map((x, i) => x - b[i]));

/** Directions round the holes, as an eye at `eye` sees them: out to `wide` rad, and some further off. */
function around(eye: Vec3, wide: number, count: number): Vec3[] {
  const { p, theta, phi } = polar(eye);
  return Array.from({ length: count }, (_, i) => {
    const angle = i % 8 === 0 ? 0.2 + (2.6 * i) / count : wide * Math.sqrt((i + 0.5) / count);
    const [c, s] = [Math.cos(2.4 * i), Math.sin(2.4 * i)];
    const out = p.map(
      (x, j) => -Math.cos(angle) * x + Math.sin(angle) * (c * theta[j] + s * phi[j]),
    );
    return out as Vec3;
  });
}

describe.skipIf(!hasGpu)("the shader against the reference", () => {
  it("compiles", async () => {
    expect(await shaderErrors(viewShader)).toEqual([]);
  });

  const eyes: Record<string, [t: number, eye: Vec3]> = {
    "long before": [-300, [10, -45, 25]],
    "edge on, shortly before": [-20, [50, 5, 0]],
    "while they merge": [2, [0, -30, 30]],
    "after it": [60, [0, -50, 5]],
  };
  it.each(Object.entries(eyes))("finds the same stars %s", async (_, [t, eye]) => {
    const directions = around(eye, 0.35, 160);
    const found = await follow(t, eye, directions);
    const errors: number[] = [];
    let differ = 0;
    directions.forEach((d, i) => {
      const { from, frequency } = trace(t, eye, d, 0.1);
      const dark = Math.hypot(...found[i].from) === 0;
      if (dark !== !from) differ++;
      else if (from) {
        errors.push(between(found[i].from, from));
        if (between(from, d) < 0.5)
          expect(Math.abs(found[i].frequency / frequency - 1)).toBeLessThan(0.02);
      }
    });
    errors.sort((a, b) => a - b);
    // Next to the edge of a shadow the smallest difference decides.
    expect(differ).toBeLessThanOrEqual(2);
    expect(errors[Math.floor(0.5 * errors.length)]).toBeLessThan(6e-4);
    expect(errors[Math.floor(0.9 * errors.length)]).toBeLessThan(1.5e-3);
  });

  it("shifts stars as the formula says", async () => {
    const eye: Vec3 = [20, 30, 35];
    const directions = around(eye, 3, 100);
    const found = await follow(0, eye, directions);
    const h = strain(0, eye);
    directions.forEach((d, i) =>
      expect(between(found[i].shift, shift(d, polar(eye), h))).toBeLessThan(2e-6),
    );
  });
});
