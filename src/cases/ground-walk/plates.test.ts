import { describe, expect, it } from "vitest";
import { flatChart } from "../../ground/terrain";
import { transformVec } from "../../math/mat4";
import { FLAT } from "../../math/space";
import { type Vec4, vec4 } from "../../math/vec4";
import { FLOATS_PER_VERTEX, type MeshData } from "../../render/curved/mesh-data";
import { type SpaceId, buildQuotient, copies } from "../../quotient/quotients";
import { edge, letter, onPlate, plates, trays } from "./plates";

const L = 16;
const flat = () => 0;

/** The floor of a universe whose third gluing goes up (torus) or along the floor (Klein bottle). */
function floorOf(kind: SpaceId, up: 1 | 2) {
  const [a, b] = [0, 3 - up];
  const place = (x: number, z: number, w: number): Vec4 => {
    const p = vec4(0, 0, 0, w);
    p[a] = x;
    p[b] = z;
    return p;
  };
  const normal = vec4(0, 0, 0, 0);
  normal[up] = 1;
  const all = plates(L, 0.8);
  const chart = flatChart({
    space: FLAT,
    unit: 1,
    size: L,
    parts: all,
    coords: (p) => [p[a], p[b]],
    point: (x, z) => place(x, z, 1),
    up: () => normal,
    along: (_x, _z, dx, dz) => place(dx, dz, 0),
    images: (p) => [p],
    waves: () => [],
  });
  const gs = copies(buildQuotient(kind, { size: L, p: 2 }), 1.8 * L).map((c) => c.g);
  return { all, chart, gs, up };
}

const points = ({ vertices: v }: MeshData): Vec4[] =>
  Array.from({ length: v.length / FLOATS_PER_VERTEX }, (_, i) => {
    const at = i * FLOATS_PER_VERTEX;
    return vec4(v[at], v[at + 1], v[at + 2], v[at + 3]);
  });

const same = (p: Vec4, q: Vec4): boolean => p.every((x, i) => Math.abs(x - q[i]) < 1e-5);

/** Where the copies whose middle is offset by (dx, dz) in the floor and `floors` up put a mesh. */
function placed(f: ReturnType<typeof floorOf>, mesh: MeshData, [dx, dz, floors]: number[]) {
  const b = 3 - f.up;
  const g = f.gs.find(
    (m) =>
      Math.abs(m[12] - dx * L) < 1e-9 &&
      Math.abs(m[12 + b] - dz * L) < 1e-9 &&
      Math.abs(m[12 + f.up] - floors * L) < 1e-9,
  )!;
  return points(mesh).map((p) => {
    const q = transformVec(g, p);
    q[0] -= dx * L;
    q[b] -= dz * L;
    q[f.up] -= floors * L;
    return q;
  });
}

const covers = (a: readonly Vec4[], b: readonly Vec4[]): boolean =>
  a.every((p) => b.some((q) => same(p, q)));

describe("the plates of a closed floor", () => {
  it.each([
    ["three-torus", 2, [0, 0, 1]],
    ["half-turn", 2, [0, 0, 1]],
    ["mirror-flip", 1, [0, 1, 0]],
  ] as const)("fit together in the %s, whichever way a copy is placed", (kind, up, way) => {
    const f = floorOf(kind, up);
    const mesh = trays(f.chart, flat, f.all, false);
    expect(covers(placed(f, mesh, [...way]), points(mesh))).toBe(true);
  });

  it("carry a letter that tells every placing from the others", () => {
    const at = (kind: SpaceId, up: 1 | 2, way: number[]) => {
      const f = floorOf(kind, up);
      const mesh = letter(f.chart, flat, f.all, L, 1, false);
      return covers(placed(f, mesh, way), points(mesh));
    };
    expect(at("three-torus", 2, [0, 0, 1])).toBe(true);
    expect(at("half-turn", 2, [0, 0, 1])).toBe(false);
    expect(at("mirror-flip", 1, [0, 1, 0])).toBe(false);
    expect(at("mirror-flip", 1, [1, 0, 0])).toBe(true);
  });

  it("have edges whose arrows turn round only where the gluing reverses them", () => {
    const klein = floorOf("mirror-flip", 1);
    const x = edge(klein.chart, flat, L, "x", false);
    const z = edge(klein.chart, flat, L, "z", false);
    expect(covers(placed(klein, x, [1, 0, 0]), points(x))).toBe(true);
    expect(covers(placed(klein, x, [0, 1, 0]), points(x))).toBe(false);
    // The mirror carries the blue edge at −L/2 to the one at +L/2, still pointing the same way.
    const moved = placed(klein, z, [0, 1, 0]).map((p) => vec4(p[0] - L, p[1], p[2], p[3]));
    expect(covers(moved, points(z))).toBe(true);
  });

  it("are all there is of the ground", () => {
    const { all, chart } = floorOf("three-torus", 2);
    expect(all).toHaveLength(4);
    expect(chart.blocks.vertices.every((c) => onPlate(all, c, -1e-9))).toBe(true);
    expect(chart.blocks.vertices).toHaveLength(4 * (chart.blocks.n + 1) ** 2);
    expect(chart.area).toBeCloseTo(4 * 7.2 ** 2, 9);
    expect(onPlate(all, [0, 0, 0], 0)).toBe(false);
    for (const size of [6, 16, 35, 36, 60]) expect(Math.sqrt(plates(size, 3).length) % 2).toBe(0);
  });
});
