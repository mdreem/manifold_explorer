import { describe, expect, it } from "vitest";
import { resolveIncludes } from "../shell/wgsl/include";
import { compute, createBuffer, hasGpu, shaderErrors, testDevice } from "../testing/gpu";
import { type Noise, type Vec3, levels } from "./field";
import { type Ray, stepLength, trace, unit } from "./geometry";
import { TileTexture, toHalf } from "./gpu";
import { type Behind, PARAMS_LENGTH, packParams } from "./params";
import { snippets, viewShader, wallShader } from "./shaders";
import probe from "./testing/probe.wgsl?raw";

const FRAME = [
  [0, 0, 0, 1],
  [1, 0, 0, 0],
  [0, 0, 1, 0],
  [0, -1, 0, 0],
];
const [DISTANCE, SIZE] = [16, 4];

/** Where the shipped shader finds that rays from `at` in these directions end. */
async function follow(noise: Noise, at: Vec3, ways: readonly Vec3[], behind: Behind = "sky") {
  const data = new Float32Array(PARAMS_LENGTH);
  packParams(data, {
    ...{ noise, at, frame: FRAME, fx: 1, fy: 1, pixel: 1e-3, step: stepLength(noise, 0.1) },
    ...{ behind, distance: DISTANCE, size: SIZE, doppler: true, beaming: false, exposure: 1 },
    ...{ grid: false, width: 1, height: 1 },
  });
  const params = await createBuffer(data, "uniform");
  const input = await createBuffer(new Float32Array(ways.flatMap((w) => [...w, 0])), "storage");
  const output = await createBuffer(ways.length * 16, "storage");
  const tile = new TileTexture(await testDevice());
  const pass = {
    code: resolveIncludes(probe, snippets),
    entryPoint: "probe",
    bindings: { 0: params, 1: input, 2: output, 10: tile.view, 11: tile.sampler },
    workgroups: Math.ceil(ways.length / 64),
  };
  const raw = await compute([pass], output);
  tile.dispose();
  for (const b of [params, input, output]) b.destroy();
  return ways.map((_, i) => {
    const [x, y, z, what] = raw.subarray(4 * i, 4 * i + 4);
    return { place: [x, y, z] as Vec3, what };
  });
}

const apart = (a: Vec3, b: Vec3) => Math.hypot(...a.map((x, i) => x - b[i]));
/** Directions round +y. */
const ways = Array.from({ length: 256 }, (_, n) =>
  unit([((n % 16) - 7.5) / 24, 1, (Math.floor(n / 16) - 7.5) / 24]),
);

it("numbers with 16 bits are as they should be", () => {
  const known: [number, number][] = [
    [0, 0],
    [1, 0x3c00],
    [-2, 0xc000],
    [0.1, 0x2e66],
    [65504, 0x7bff],
    [1.99999, 0x4000],
  ];
  for (const [x, bits] of known) expect(toHalf(x)).toBe(bits);
});

describe.skipIf(!hasGpu)("the shaders of the noisy space", () => {
  it("compile", async () => {
    for (const code of [resolveIncludes(probe, snippets), viewShader, wallShader])
      expect(await shaderErrors(code)).toEqual([]);
  });

  const noises: Record<string, [Noise, Vec3]> = {
    "weak noise": [{ strength: 1e-3, size: 2.5, fine: 0, pattern: 1 }, [0, -21, 0]],
    "noise with folds": [{ strength: 0.01, size: 2.5, fine: 0, pattern: 2 }, [0, -21, 0]],
    "fine structure": [{ strength: 0.01, size: 2.5, fine: 0.3, pattern: 1 }, [0, -21, 0]],
    "small lumps from inside": [{ strength: 0.02, size: 1, fine: 0, pattern: 3 }, [1, -2, 0.5]],
    "strong noise": [{ strength: 0.05, size: 3, fine: 0, pattern: 1 }, [0, -21, 0]],
  };

  /** Errors are given as the change of aim that would explain them (backward error), as for the two black holes. */
  it.each(Object.entries(noises))(
    "follow light as exactly as a pixel needs, in %s",
    async (_, [noise, at]) => {
      const all = levels(noise);
      const h = stepLength(noise, 0.02);
      const exactly = (way: Vec3) => trace(all, { at, way: unit(way) }, h).end.way;
      const got = await follow(noise, at, ways);
      const errors = ways.map((way, i) => {
        expect(got[i].what).toBe(0);
        const exact = exactly(way);
        const turn = Math.max(
          ...[0, 2].map(
            (c) =>
              apart(exactly(way.map((x, j) => x + (j === c ? 1e-6 : 0)) as Vec3), exact) / 1e-6,
          ),
        );
        return apart(got[i].place, exact) / (1 + turn);
      });
      errors.sort((a, b) => a - b);
      // A pixel is about 1e-3 rad. Half of the rays are within one, and 95 % within three, also in
      // the worst of these. Such an error bends the picture smoothly, a little differently than it should.
      expect(errors[128]).toBeLessThan(1e-3);
      expect(errors[243]).toBeLessThan(3e-3);
    },
  );

  it("find the planet and the wall where they are", async () => {
    const flat: Noise = { strength: 0, size: 2, fine: 0, pattern: 1 };
    const bent: Noise = { strength: 0.01, size: 2.5, fine: 0, pattern: 1 };
    const at: Vec3 = [0, -21, 0];
    for (const noise of [flat, bent]) {
      const [planet, wall] = [
        await follow(noise, at, ways, "planet"),
        await follow(noise, at, ways, "wall"),
      ];
      let hits = 0;
      ways.forEach((way, i) => {
        // The last straight part of the way, with the steps of the shader.
        const ray: Ray = trace(levels(noise), { at, way }, stepLength(noise, 0.1)).end;
        const s = (DISTANCE - ray.at[1]) / ray.way[1];
        const p = ray.at.map((x, c) => x + s * ray.way[c]) as Vec3;
        const edge = Math.max(Math.abs(p[0]), Math.abs(p[2]));
        if (Math.abs(edge - SIZE) > 0.05) expect(wall[i].what).toBe(edge < SIZE ? 2 : 0);
        if (wall[i].what === 2) expect(apart(wall[i].place, unit(p))).toBeLessThan(3e-3);
        if (planet[i].what !== 1) return;
        hits++;
        // On the ground, on the ray, on the near side.
        const on = planet[i].place.map((x, c) => SIZE * x + (c === 1 ? DISTANCE : 0)) as Vec3;
        const from = on.map((x, c) => x - ray.at[c]) as Vec3;
        expect(apart(unit(from), ray.way)).toBeLessThan(5e-3);
        expect(planet[i].place.reduce((t, x, c) => t + x * ray.way[c], 0)).toBeLessThan(0.02);
      });
      expect(hits).toBeGreaterThan(3);
    }
  });
});
