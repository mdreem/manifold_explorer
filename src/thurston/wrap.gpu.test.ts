import { describe, expect, it } from "vitest";
import { seeded } from "../math/random";
import { compute, createBuffer, hasGpu } from "../testing/gpu";
import { type Vec3, inverse, mul, nilLattice, solLattice } from "./geometry";
import { marchShader } from "./shaders";

/** Steps per way through the cells. */
const STEPS = 24;
const WAYS = 64;

/** Follows ways given as many small moves (right translations), wrapping after each. */
const probe = `${marchShader}
@group(0) @binding(8) var<storage, read> moves: array<vec4f>;
@group(0) @binding(9) var<storage, read_write> ends: array<vec4f>;
@compute @workgroup_size(1)
fn follow(@builtin(global_invocation_id) id: vec3u) {
  var at = Wrapped(vec3f(0.0), vec3f(0.0));
  for (var i = 0u; i < ${STEPS}u; i++) {
    at = wrap(Wrapped(mul(at.p, moves[id.x * ${STEPS}u + i].xyz), at.word));
  }
  ends[2u * id.x] = vec4f(at.p, 0.0);
  ends[2u * id.x + 1u] = vec4f(at.word, 0.0);
}`;

describe.skipIf(!hasGpu)("wrapping rays in Nil and Sol", () => {
  for (const lattice of [nilLattice(2), solLattice(2)])
    it(`${lattice.g}: names a copy the same whichever way a ray gets there`, async () => {
      const { g, basis, inv, height } = lattice;
      const random = seeded(3);
      const place = (size: number): Vec3 =>
        [0, 1, 2].map((i) => (2 * random() - 1) * size * (i === 2 ? height : 2)) as Vec3;
      // Ways in pairs with the same end, through different places on their way.
      const moves: number[] = [];
      const targets: Vec3[] = [];
      for (let way = 0; way < WAYS; way++) {
        if (way % 2 === 0) targets.push(place(1.6));
        const stops = [[0, 0, 0] as Vec3, place(1.6), place(1.6), targets[way >> 1]];
        const each = STEPS / 3;
        let at = stops[0];
        for (let i = 1; i <= STEPS; i++) {
          const leg = Math.floor((i - 1) / each);
          const w = (i - leg * each) / each;
          const to = stops[leg].map((x, c) => x + w * (stops[leg + 1][c] - x)) as Vec3;
          moves.push(...mul(g, inverse(g, at), to), 0);
          at = to;
        }
      }
      const params = new Float32Array(44);
      params[3] = g === "nil" ? 0 : 1;
      params.set([...basis[0], ...basis[1], ...inv[0], ...inv[1], height], 20);
      const ends = await createBuffer(WAYS * 32, "storage");
      const bindings = {
        0: await createBuffer(params, "uniform"),
        8: await createBuffer(Float32Array.from(moves), "storage"),
        9: ends,
      };
      const got = await compute(
        [{ code: probe, entryPoint: "follow", workgroups: WAYS, bindings }],
        ends,
      );
      const names = new Set<string>();
      let compared = 0;
      for (let way = 0; way < WAYS; way += 2) {
        const [a, b] = [way, way + 1].map((i) => Array.from(got.subarray(8 * i, 8 * i + 8)));
        // Inside the box.
        for (const [x, y, z] of [a, b]) {
          expect(Math.abs(inv[0][0] * x + inv[0][1] * y)).toBeLessThan(0.5001);
          expect(Math.abs(inv[1][0] * x + inv[1][1] * y)).toBeLessThan(0.5001);
          expect(Math.abs(z / height)).toBeLessThan(0.5001);
        }
        // On a wall, rounding decides on which side it is.
        if (Math.max(...[0, 1, 2].map((i) => Math.abs(a[i] - b[i]))) > 0.01) continue;
        compared++;
        expect(a.slice(4, 7)).toEqual(b.slice(4, 7));
        names.add(a.slice(4, 7).join());
      }
      expect(compared).toBeGreaterThan(25);
      expect(names.size).toBeGreaterThan(15);
    });
});
