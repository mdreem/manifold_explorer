import { describe, expect, it } from "vitest";
import { type P3, TEXTURED_VERTEX_BYTES, dot } from "../render/curved/textured-mesh";
import { STONES, STONE_REACH, stoneMeshes } from "./stone";

type Mesh = ReturnType<typeof stoneMeshes>[number];

/** Places and normals of a mesh. */
function skin(m: Mesh): { p: P3; n: P3 }[] {
  const view = new DataView(m.vertices.buffer);
  return Array.from({ length: m.vertices.length / TEXTURED_VERTEX_BYTES }, (_, i) => {
    const at = i * TEXTURED_VERTEX_BYTES;
    return {
      p: [0, 4, 8].map((o) => view.getFloat32(at + o, true)) as unknown as P3,
      n: [12, 13, 14].map((o) => view.getInt8(at + o) / 127) as unknown as P3,
    };
  });
}

const place = ({ p }: { p: P3 }) => p.map((x) => x.toFixed(5)).join();

describe.each(STONES.map((s) => [s.seed, s] as const))("stone %i", (_, style) => {
  const deep = 0.12;
  const lying = stoneMeshes(style, { deep });
  const floating = stoneMeshes(style);

  it("lies in the ground, but no deeper than its bed", () => {
    for (const m of lying) {
      const heights = skin(m).map(({ p }) => p[1]);
      expect(Math.min(...heights)).toBeCloseTo(-deep, 5);
      expect(Math.max(...heights)).toBeGreaterThan(0.2);
    }
  });

  it("is no larger than the levels of detail count on", () => {
    for (const { p } of [...lying, ...floating].flatMap(skin))
      expect(Math.hypot(...p)).toBeLessThan(STONE_REACH);
  });

  it("keeps its shape and its light when the level of detail changes", () => {
    const finest = new Map(skin(lying[0]).map((v) => [place(v), v.n]));
    for (const coarser of lying.slice(1))
      for (const v of skin(coarser)) {
        const n = finest.get(place(v));
        expect(n).toBeDefined();
        for (let k = 0; k < 3; k++) expect(v.n[k]).toBeCloseTo(n![k], 5);
      }
  });

  it("has normals that point out of it", () => {
    for (const { p, n } of skin(floating[0])) {
      expect(Math.hypot(...n)).toBeCloseTo(1, 1);
      expect(dot(p, n)).toBeGreaterThan(0);
    }
  });

  it("is much cheaper from far away", () => {
    const triangles = lying.map((m) => m.indices.length / 3);
    expect(triangles).toEqual([5120, 1280, 320, 80]);
  });
});
