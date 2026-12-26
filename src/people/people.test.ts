/// <reference types="node" />
import { readFileSync, statSync } from "node:fs";
import { type Mat4, identity } from "../math/mat4";
import * as S3 from "../math/s3";
import { describe, expect, it } from "vitest";
import {
  FLOATS_PER_BONE,
  SKINNED_VERTEX_BYTES,
  type Viewpoint,
  levelOfDetail,
  withCoarser,
} from "../render/curved/skinned";
import { type PersonInfo, clipTime, eyePosition, parsePerson } from "./people";

const FOLDER = "public/people/";
const infos = JSON.parse(readFileSync(`${FOLDER}people.json`, "utf8")) as PersonInfo[];

function read(info: PersonInfo) {
  const b = readFileSync(`${FOLDER}${info.id}.bin`);
  return parsePerson(
    info,
    b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer,
  );
}

/** Skins every vertex at one clip frame; returns [x, y, z] in metres. */
function skinned(info: PersonInfo, frame: number): number[][] {
  const { vertices, palette } = read(info);
  const view = new DataView(vertices.buffer, vertices.byteOffset, vertices.byteLength);
  return Array.from({ length: info.lods[0].vertices }, (_, i) => {
    const at = i * SKINNED_VERTEX_BYTES;
    const p = [0, 4, 8].map((o) => view.getFloat32(at + o, true));
    const out = [0, 0, 0];
    for (let k = 0; k < 4; k++) {
      const m = (frame * info.bones + vertices[at + 20 + k]) * FLOATS_PER_BONE;
      const w = vertices[at + 24 + k] / 255;
      for (let r = 0; r < 3; r++)
        out[r] +=
          w *
          (palette[m + 4 * r] * p[0] +
            palette[m + 4 * r + 1] * p[1] +
            palette[m + 4 * r + 2] * p[2] +
            palette[m + 4 * r + 3]);
    }
    return out;
  });
}

describe("people", () => {
  it.each(infos)("$id has valid indices, joints and weights", (info) => {
    const { vertices, indices } = read(info);
    expect(statSync(`${FOLDER}${info.id}.webp`).size).toBeGreaterThan(1000);
    // WebGPU writes buffers in whole 32-bit words.
    expect(indices.byteLength % 4).toBe(0);
    let first = 0;
    for (const lod of info.lods) {
      expect(Math.max(...indices.subarray(first, first + lod.indices))).toBe(lod.vertices - 1);
      first += lod.indices;
    }
    for (let i = 0; i < vertices.length / SKINNED_VERTEX_BYTES; i++) {
      const at = i * SKINNED_VERTEX_BYTES;
      const w = vertices.subarray(at + 24, at + 28);
      expect(w[0] + w[1] + w[2] + w[3]).toBe(255);
      expect(Math.max(...vertices.subarray(at + 20, at + 24))).toBeLessThan(info.bones);
    }
  });

  it.each(infos)("$id is of adult height and stands on the ground all through the walk", (info) => {
    // The player's standing clip follows the walk.
    for (let f = 0; f < info.frames + (info.player?.idleFrames ?? 0); f += 6) {
      const ys = skinned(info, f).map((p) => p[1]);
      expect(Math.abs(Math.min(...ys))).toBeLessThan(0.025);
      const height = Math.max(...ys) - Math.min(...ys);
      expect(height).toBeGreaterThan(1.5);
      expect(height).toBeLessThan(2);
    }
  });

  it.each(infos)("$id swings no part more than 4.2 times as fast as they walk", (info) => {
    // With light at 10 m/s and people at up to 1.7 m/s, no foot may outrun light.
    let last = skinned(info, info.frames - 1);
    let fastest = 0;
    for (let f = 0; f < info.frames; f++) {
      const now = skinned(info, f);
      now.forEach((p, i) => {
        fastest = Math.max(fastest, Math.hypot(...p.map((x, k) => x - last[i][k])));
      });
      last = now;
    }
    expect((fastest * info.frames) / info.stride).toBeLessThan(4.2);
  });

  it("puts the player's camera at eye height, just in front of the face, moving smoothly", () => {
    const players = infos.filter((i) => i.player);
    expect(players).toHaveLength(1);
    const [info] = players;
    const data = read(info);
    const at = (distance: number, walk: number) =>
      eyePosition(info, data, { distance, walk, time: 0.4 });
    for (const walk of [0, 0.5, 1]) {
      let last = at(0, walk);
      for (let d = 0; d <= 2 * info.stride; d += info.stride / 64) {
        const [x, y, z] = at(d, walk);
        expect(Math.abs(x)).toBeLessThan(0.08);
        expect(y).toBeGreaterThan(1.55);
        expect(y).toBeLessThan(1.8);
        expect(z).toBeLessThan(-0.08);
        expect(z).toBeGreaterThan(-0.35);
        // At most a centimetre per 64th of a cycle, also where the clip starts over.
        expect(Math.hypot(x - last[0], y - last[1], z - last[2])).toBeLessThan(0.01);
        last = [x, y, z];
      }
    }
  });

  it.each(infos)("$id has a far level of detail that keeps the shape", (info) => {
    const file = read(info);
    const { lods, vertices, indices } = withCoarser(file, 0.2);
    const v = new DataView(vertices.buffer);
    const spans = lods.map((lod, n) => {
      const sum = (key: "vertices" | "indices") =>
        lods.slice(0, n).reduce((total, l) => total + l[key], 0);
      const used = indices.subarray(sum("indices"), sum("indices") + lod.indices);
      expect(Math.max(...used)).toBeLessThan(lod.vertices);
      const heights = Array.from(used, (i) =>
        v.getFloat32((sum("vertices") + i) * SKINNED_VERTEX_BYTES + 4, true),
      );
      return [Math.min(...heights), Math.max(...heights)];
    });
    expect(lods[3].indices).toBeLessThan(0.55 * lods[2].indices);
    // A pixel or so, where it is used.
    const [low, high] = spans[3];
    expect(Math.abs(low - spans[2][0])).toBeLessThan(0.1);
    expect(Math.abs(high - spans[2][1])).toBeLessThan(0.1);
    expect(vertices.subarray(0, file.vertices.length)).toEqual(file.vertices);
  });

  it("chooses detail by apparent size, and drops only what cannot be seen", () => {
    const R = 20;
    const from = (curvature: 1 | 0 | -1): Viewpoint => ({ view: identity(), unit: R, curvature });
    const s3 = (metres: number): Mat4 => S3.translation(S3.tangentAtOrigin(0, 0, -metres / R));
    expect(levelOfDetail(s3(3), from(1))).toBe(0);
    expect(levelOfDetail(s3(15), from(1))).toBe(1);
    // Close to the antipode a person looks as large as close by.
    expect(levelOfDetail(s3(Math.PI * R - 3), from(1))).toBe(0);
    const flat = (z: number): Mat4 => {
      const m = identity();
      m[14] = z / R;
      return m;
    };
    expect(levelOfDetail(flat(-50), from(0))).toBe(2);
    expect(levelOfDetail(flat(1), from(0))).toBe(0);
    expect(levelOfDetail(flat(5), from(0))).toBe(-1);
    expect(levelOfDetail(flat(5), from(1))).toBe(0);
  });

  it("advances the clip by distance walked, and loops", () => {
    const info = infos[0];
    expect(clipTime(info, 0)).toBe(0);
    expect(clipTime(info, info.stride / 2)).toBeCloseTo(info.frames / 2);
    expect(clipTime(info, 7.25 * info.stride)).toBeCloseTo(info.frames / 4);
    expect(clipTime(info, -1e-18)).toBeLessThan(info.frames);
  });
});
