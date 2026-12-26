import { seeded } from "../math/random";
import { describe, expect, it } from "vitest";
import { buildQuotient, copies, wrap } from "../quotient/quotients";
import { SphereWall } from "./sphere-wall";
import { column, transformVec } from "../math/mat4";
import * as S3 from "../math/s3";
import { FLAT, SPHERICAL } from "../math/space";
import { type Vec4, vec4 } from "../math/vec4";
import { FLOATS_PER_VERTEX } from "../render/curved/mesh-data";
import { FrameGround, flatFloor } from "./frame-ground";
import { latticeWaves, spaceWaves } from "./relief";
import {
  FLOATS_PER_LOOK,
  FLOATS_PER_TUFT_LOOK,
  ShadowMap,
  Terrain,
  flatChart,
  sphereChart,
} from "./terrain";

const L = 20;
const BUMPS = 0.4;

/** The Klein-bottle floor (up = y) of the mirror-flip universe. */
function kleinBottle(house: Vec4) {
  const q = buildQuotient("mirror-flip", { size: L, p: 2 });
  const near = copies(q, 1.5 * L).map((c) => c.g);
  const surface = flatFloor({ up: 1, size: L, wrap: (m) => wrap(q, m).moved, near });
  const chart = flatChart({
    space: FLAT,
    unit: 1,
    size: L,
    coords: (p) => [p[0], p[2]],
    point: (x, z) => vec4(x, 0, z, 1),
    up: () => vec4(0, 1, 0, 0),
    along: (_x, _z, dx, dz) => vec4(dx, 0, dz, 0),
    images: (p) => surface.images(p),
    waves: (band, count, rnd) => latticeWaves(L, band, count, rnd, true),
  });
  return { near, surface, terrain: new Terrain(chart, BUMPS, [house]) };
}

const R = 15;
const RHO = 0.62 * Math.PI;
const wallPoint = (x: number, y: number, z: number): Vec4 => {
  const s = Math.sin(RHO) / Math.hypot(x, y, z);
  return vec4(s * x, s * y, s * z, Math.cos(RHO));
};
const planet = new Terrain(sphereChart(SPHERICAL, R, RHO, spaceWaves), BUMPS, [wallPoint(1, 0, 0)]);

describe("bumps", () => {
  it("fit together where a Klein bottle is glued, mirror image and house included", () => {
    const { near, terrain } = kleinBottle(vec4(8, 0, -9, 1));
    const onFloor = near.filter((g) => Math.abs(g[13]) < 1e-9);
    expect(onFloor.some((g) => g[0] < 0)).toBe(true);
    const rnd = seeded(1);
    let glued = 0;
    for (let i = 0; i < 400; i++) {
      // Points on and near the edges, whose copies are near the edges too.
      const p = vec4(L * (rnd() - 0.5), 0, (rnd() < 0.5 ? -0.5 : 0.5) * L + rnd() - 0.5, 1);
      for (const g of onFloor) {
        const q = transformVec(g, p);
        if (Math.max(Math.abs(q[0]), Math.abs(q[2])) > 0.5 * L + 0.5) continue;
        glued++;
        expect(terrain.rise(q)).toBeCloseTo(terrain.rise(p), 9);
      }
    }
    expect(glued).toBeGreaterThan(600);
  });

  it("are there, but not too high, and leave houses on level ground", () => {
    const rnd = seeded(2);
    const heights = Array.from({ length: 2000 }, () => planet.height(planet.chart.random(rnd))).map(
      Math.abs,
    );
    expect(Math.max(...heights)).toBeGreaterThan(0.5 * BUMPS);
    expect(Math.max(...heights)).toBeLessThan(1.6 * BUMPS);
    // 4 m from the middle of the house.
    const a = 4 / (R * Math.sin(RHO));
    expect(planet.rise(wallPoint(Math.cos(a), Math.sin(a), 0))).toBeCloseTo(0, 12);
  });
});

describe("walkers on bumps", () => {
  it("stand on the bumps, and settling undoes it, on a sphere in S³", () => {
    const wall = new SphereWall(RHO, planet);
    const rnd = seeded(3);
    for (let i = 0; i < 50; i++) {
      const p = { ...wall.spawn(rnd), h: i / 50 / R };
      const body = wall.bodyFrame(p);
      const foot = RHO - S3.distance(S3.framePosition(body), vec4(0, 0, 0, 1) as S3.S3Point);
      expect(foot - p.h).toBeCloseTo(planet.rise(vec4(p.u[0], p.u[1], p.u[2], 0)), 9);
      const back = wall.settle(body);
      expect(back.h).toBeCloseTo(p.h, 9);
      for (let k = 0; k < 3; k++) expect(back.t[k]).toBeCloseTo(p.t[k], 9);
    }
  });

  it("do the same on a flat floor", () => {
    const { surface, terrain } = kleinBottle(vec4(8, 0, -9, 1));
    const ground = new FrameGround(surface, terrain);
    const rnd = seeded(4);
    for (let i = 0; i < 50; i++) {
      const p = { ...ground.spawn(rnd), h: 0.3 };
      const body = ground.bodyFrame(p);
      expect(body[13]).toBeCloseTo(0.3 + terrain.rise(column(p.frame, 3)), 9);
      const back = ground.settle(ground.wrap(body));
      expect(back.h).toBeCloseTo(0.3, 9);
      for (let k = 0; k < 16; k++) expect(back.frame[k]).toBeCloseTo(p.frame[k], 9);
    }
  });
});

describe("the ground's mesh", () => {
  it("lies where the walkers stand, also between its vertices", () => {
    const { vertices, indices } = planet.mesh();
    const at = (i: number) =>
      vertices.subarray(FLOATS_PER_VERTEX * i, FLOATS_PER_VERTEX * i + 4) as unknown as Vec4;
    for (let t = 0; t < indices.length; t += 3 * 97) {
      const m = vec4(0, 0, 0, 0);
      for (const v of indices.subarray(t, t + 3)) at(v).forEach((x, k) => (m[k] += x));
      const l = Math.hypot(...m);
      const height = RHO - Math.acos(m[3] / l);
      expect(Math.abs(height - planet.rise(m)) * R).toBeLessThan(0.03);
    }
  });

  it("has normals at right angles to it", () => {
    const { vertices, indices } = planet.mesh();
    const at = (i: number, k: number) => vertices[FLOATS_PER_VERTEX * i + k];
    for (let t = 0; t < indices.length; t += 3 * 31) {
      const [a, b] = indices.subarray(t, t + 2);
      let along = 0;
      let length = 0;
      for (let k = 0; k < 4; k++) {
        const step = at(b, k) - at(a, k);
        // The mean of the normals at both ends, as the edge bends between them.
        along += (step * (at(a, 4 + k) + at(b, 4 + k))) / 2;
        length += step * step;
      }
      expect(Math.abs(along) / Math.sqrt(length)).toBeLessThan(0.02);
    }
  });

  it("has a look for each vertex, darker under a tree", () => {
    const tree = wallPoint(0, 1, 0);
    const mesh = planet.mesh();
    const open = new ShadowMap(planet.chart, []);
    const bright = planet.look(open);
    const dark = planet.look(new ShadowMap(planet.chart, [{ at: tree, radius: 3, depth: 0.5 }]));
    const tufts = planet.tufts(open);
    expect(bright.length / FLOATS_PER_LOOK).toBe(mesh.vertices.length / FLOATS_PER_VERTEX);
    expect(tufts.look.length / FLOATS_PER_TUFT_LOOK).toBe(
      tufts.mesh.vertices.length / FLOATS_PER_VERTEX,
    );
    const light = (l: Float32Array) => l.filter((_, i) => i % FLOATS_PER_LOOK === 7);
    expect(Math.min(...light(bright))).toBe(1);
    expect(Math.min(...light(dark))).toBeLessThan(0.6);
  });
});
