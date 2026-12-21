/// <reference types="node" />
import { readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FLOATS_PER_BONE, SKINNED_VERTEX_BYTES } from "../render/curved/skinned";
import { type PersonInfo, clipTime, parsePerson } from "./people";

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
  return Array.from({ length: info.vertices }, (_, i) => {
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
    expect(Math.max(...indices)).toBe(info.vertices - 1);
    for (let i = 0; i < info.vertices; i++) {
      const at = i * SKINNED_VERTEX_BYTES;
      const w = vertices.subarray(at + 24, at + 28);
      expect(w[0] + w[1] + w[2] + w[3]).toBe(255);
      expect(Math.max(...vertices.subarray(at + 20, at + 24))).toBeLessThan(info.bones);
    }
  });

  it.each(infos)("$id is of adult height and stands on the ground all through the walk", (info) => {
    for (let f = 0; f < info.frames; f += 6) {
      const ys = skinned(info, f).map((p) => p[1]);
      expect(Math.abs(Math.min(...ys))).toBeLessThan(0.025);
      const height = Math.max(...ys) - Math.min(...ys);
      expect(height).toBeGreaterThan(1.5);
      expect(height).toBeLessThan(2);
    }
  });

  it("advances the clip by distance walked, and loops", () => {
    const info = infos[0];
    expect(clipTime(info, 0)).toBe(0);
    expect(clipTime(info, info.stride / 2)).toBeCloseTo(info.frames / 2);
    expect(clipTime(info, 7.25 * info.stride)).toBeCloseTo(info.frames / 4);
    expect(clipTime(info, -1e-18)).toBeLessThan(info.frames);
  });
});
