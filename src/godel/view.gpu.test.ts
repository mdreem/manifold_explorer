import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type PersonInfo, parsePerson } from "../people/people";
import { joinTraced, tracedPerson } from "../people/traced";
import { resolveIncludes } from "../shell/wgsl/include";
import { compute, createBuffer, hasGpu, shaderErrors } from "../testing/gpu";
import { type Flat, lightFrom, seenFrom } from "./geometry";
import {
  PARAMS_LENGTH,
  type Standing,
  type ViewParams,
  WAY_LENGTH,
  packParams,
  packWay,
} from "./params";
import { snippets, viewShader } from "./shaders";
import probe from "./testing/probe.wgsl?raw";
import { momentAt, planTrip, visibleParts } from "./trip";

type Vec3 = [number, number, number];

const FRAME = [
  [0, 0, 0, 1],
  [1, 0, 0, 0],
  [0, 1, 0, 0],
  [0, 0, 1, 0],
];
const BASE: ViewParams = {
  ...{ R: 10, q: [0, 0], z: 1.7, frame: FRAME, fx: 1, fy: 1, pixel: 1e-3, c: 3 },
  ...{ doppler: true, beaming: true, exposure: 1, brightness: 1 },
  ...{ floor: 0, stars: false, parts: 0, bodies: [] },
};

const read = (info: PersonInfo) => {
  const b = readFileSync(`public/people/${info.id}.bin`);
  return parsePerson(info, new Uint8Array(b).buffer);
};
const infos = JSON.parse(readFileSync("public/people/people.json", "utf8")) as PersonInfo[];
const player = infos.find((i) => i.player)!;

async function run(
  entryPoint: "paths" | "hits",
  view: Partial<ViewParams>,
  rays: readonly (readonly [...Vec3, number])[],
  way = new Float32Array(WAY_LENGTH),
) {
  const data = new Float32Array(PARAMS_LENGTH);
  packParams(data, { ...BASE, ...view });
  const params = await createBuffer(data, "uniform");
  const starts = await createBuffer(new Float32Array(rays.flat()), "storage");
  const found = await createBuffer(rays.length * 32, "storage");
  const made = [params, starts, found];
  const bindings: Record<number, GPUBuffer> = { 0: params, 9: starts, 10: found };
  if (entryPoint === "hits") {
    const { words } = joinTraced([tracedPerson(player, read(player), 1)]);
    bindings[7] = await createBuffer(new Float32Array(words.buffer), "storage");
    bindings[8] = await createBuffer(way, "storage");
    made.push(bindings[7], bindings[8]);
  } else delete bindings[7];
  const pass = {
    code: resolveIncludes(probe, snippets),
    ...{ entryPoint, bindings, workgroups: Math.ceil(rays.length / 64) },
  };
  const raw = await compute([pass], found);
  for (const b of made) b.destroy();
  return rays.map((_, i) => raw.subarray(8 * i, 8 * i + 8));
}

/** Evenly spread directions. */
const spread = (n: number): Vec3[] =>
  Array.from({ length: n }, (_, i) => {
    const z = 1 - (2 * (i + 0.5)) / n;
    const around = i * Math.PI * (3 - Math.sqrt(5));
    const s = Math.sqrt(1 - z * z);
    return [s * Math.cos(around), s * Math.sin(around), z];
  });
const directions = spread(300);

describe.skipIf(!hasGpu)("the shaders of Gödel's universe", () => {
  it("compile", async () => {
    expect(await shaderErrors(resolveIncludes(probe, snippets))).toEqual([]);
    expect(await shaderErrors(viewShader)).toEqual([]);
  });

  it.each([
    ["with rotation", 10, 4e-3],
    ["with hardly any", 1500, 1e-2],
    ["without", 1e5, 5e-2],
  ])("follow light as the exact formulas do %s", async (_, R, most) => {
    const [q, other]: Flat[] = [
      [3, -4],
      [-2, 5],
    ];
    const rays = directions.map((d, i) => [...d, 0.1 + (i % 50)] as [...Vec3, number]);
    const got = await run("paths", { R, q, earth: { q: other, z: 0, radius: 1, turn: 0 } }, rays);
    rays.forEach(([x, y, z, length], i) => {
      const light = lightFrom(R, [x, y, z], length);
      const garden = seenFrom(R, [-q[0], -q[1]], light.q);
      const near = seenFrom(R, other, light.q);
      const want = [...garden.q, light.ago, Math.SQRT2 * R * near.phase, ...near.q];
      want.forEach((w, j) => expect(Math.abs(got[i][j] - w)).toBeLessThan(most));
    });
  });
});

describe.skipIf(!hasGpu)("what stands in the garden", () => {
  /** Follows the exact ray in tiny steps to where it first enters the ball. */
  function enters(d: Vec3, q: Flat, z: number, radius: number, R: number): number | undefined {
    for (let l = 0; l < 110; l += 0.02) {
      const p = lightFrom(R, d, l);
      const at = seenFrom(R, q, p.q).q;
      if (Math.hypot(...at, p.z - z) < radius) return l;
    }
    return undefined;
  }

  it.each([
    ["level with you", [5, 1], 0],
    ["higher up", [-3, 6], 4],
    ["at the edge of sight", [9.8, 0], 0.5],
    ["overhead", [0, 0], 5],
  ] as [string, Flat, number][])(
    "the Earth is met where rays first reach it, %s",
    async (_, q, z) => {
      const earth = { q, z, radius: 0.8, turn: 0 };
      const many = spread(20000);
      const all = await run(
        "hits",
        { earth },
        many.map((d) => [...d, 0]),
      );
      // Some that meet it, and some that pass it close by, all within 100 m.
      const met = (i: number): boolean => all[i]?.[1] === 1 && all[i][0] < 100;
      const some = (rays: Vec3[]): Vec3[] =>
        rays.filter((_, i) => i % Math.ceil(rays.length / 60) === 0);
      const rays = [
        ...some(many.filter((_, i) => met(i))),
        ...some(many.filter((_, i) => all[i][1] !== 1 && (met(i + 144) || met(i - 233)))),
      ];
      expect(rays.length).toBeGreaterThan(60);
      const got = await run(
        "hits",
        { earth },
        rays.map((d) => [...d, 0]),
      );
      const wrong = rays.filter((d, i) => {
        const want = enters(d, q, z, 0.8, 10);
        return got[i][1] === 1
          ? want === undefined || Math.abs(got[i][0] - want) > 0.05
          : want !== undefined && want < 100;
      });
      expect(wrong).toEqual([]);
    },
    60_000,
  );

  it("a lantern overhead is a ball with rings around it", async () => {
    const rays = Array.from({ length: 400 }, (_, i): [...Vec3, number] => {
      const a = (i / 400) * (Math.PI / 2);
      return [Math.sin(a), 0, Math.cos(a), 0];
    });
    const got = (await run("hits", { lanterns: [0, 0] }, rays)).map((x) => x[1] === 2);
    const edges = got.filter((x, i) => i > 0 && x && !got[i - 1]).length;
    expect(got[0]).toBe(true);
    expect(edges).toBeGreaterThan(3);
  });
});

describe.skipIf(!hasGpu)("people", () => {
  const you: Standing = {
    ...{ q: [0, 0], z: -1.6, heading: 0, from: -1e9, to: 1e9, clock: 0, who: 0 },
  };

  it("you see yourself all round, after one round of light", async () => {
    const level = Array.from({ length: 90 }, (_, i): [...Vec3, number] => {
      const a = (i * Math.PI) / 45;
      return [Math.cos(a), Math.sin(a), -0.01, 0];
    });
    const got = await run("hits", { bodies: [you] }, level);
    for (const x of got) {
      expect(x[1]).toBe(3);
      expect(Math.abs(x[0] - Math.PI * 10)).toBeLessThan(0.5);
    }
  });

  it("the traveller is met where they were when the light left", async () => {
    const R = 10;
    const trip = planTrip(R, [1, 4], 0, 18, 1.3);
    for (const now of [4, -16]) {
      const parts = visibleParts(R, trip, [0, 0], now);
      const way = new Float32Array(WAY_LENGTH);
      packWay(way, parts, 3, 100, (w) => (w / player.stride) * player.frames);
      // The moment whose light arrives now, by search over the exact rays.
      const part = parts[now > 0 ? 0 : 1];
      let best = { miss: Infinity, d: [1, 0, 0] as Vec3, length: 0 };
      for (let a = 0; a < 2 * Math.PI; a += 0.004)
        for (let l = 0.2; l < 0.5 * Math.PI * R; l += 0.05) {
          const d: Vec3 = [Math.cos(a), Math.sin(a), 0];
          const light = lightFrom(R, d, l);
          if (-light.ago < part[0].t || -light.ago > part[part.length - 1].t) continue;
          const [m] = momentAt(part, -light.ago);
          const miss = Math.hypot(light.q[0] - m.q[0], light.q[1] - m.q[1]);
          if (miss < best.miss) best = { miss, d, length: l };
        }
      expect(best.miss).toBeLessThan(0.1);
      const at: Standing = { ...you, z: -1.1, who: undefined };
      const [got] = await run(
        "hits",
        { parts: parts.length, traveller: 0, bodies: [undefined, at] },
        [[...best.d, 0]],
        way,
      );
      expect(got[1]).toBe(3);
      expect(Math.abs(got[0] - best.length)).toBeLessThan(0.4);
      // Going away it is redder.
      if (now > 0) expect(got[3]).toBeLessThan(1);
    }
  }, 60_000);
});
