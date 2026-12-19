import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { sphericalSlice } from "./slice-map";
import { vec4 } from "./vec4";

const p = vec4(0, 0, 0, 1);
const f = vec4(0, 0, -1, 0);
const n = vec4(1, 0, 0, 0);
const map = sphericalSlice(p, f, n);

describe("two-disc map of a great 2-sphere", () => {
  it("great circles meet the rim at opposite points", () => {
    const angle = fc.double({ min: 0, max: 2 * Math.PI, noNaN: true });
    fc.assert(
      fc.property(angle, angle, angle, (a, b, c) => {
        // A great circle in the slice: cos t·u + sin t·v, u ⊥ v in span{p, f, n}.
        const u = [Math.cos(a), Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b)];
        const w0 = [-Math.sin(a), Math.cos(a) * Math.cos(b), Math.cos(a) * Math.sin(b)];
        const w1 = [0, -Math.sin(b), Math.cos(b)];
        const v = w0.map((x, i) => Math.cos(c) * x + Math.sin(c) * w1[i]);
        const at = (t: number) => {
          const k = u.map((x, i) => Math.cos(t) * x + Math.sin(t) * v[i]);
          return vec4(k[2], 0, -k[1], k[0]); // k = (p, f, n) components
        };
        // The circle crosses the rim (q·p = 0) where cos t·u0 + sin t·v0 = 0.
        const t0 = Math.atan2(-u[0], v[0]);
        const A = map.map(at(t0)),
          B = map.map(at(t0 + Math.PI));
        return (
          Math.abs(Math.hypot(A.x, A.y) - 1) < 1e-9 &&
          Math.abs(A.x + B.x) < 1e-9 &&
          Math.abs(A.y + B.y) < 1e-9
        );
      }),
    );
  });

  it("a ray leaving the camera at angle α is a line through the centre at α, on both discs", () => {
    const fx = 1.3;
    for (const xNdc of [-0.9, -0.3, 0.2, 0.8]) {
      const alpha = Math.atan(xNdc / fx); // the screen column's angle from forward
      for (const t of [0.4, 1.2, 2.5]) {
        const d = [Math.cos(alpha), Math.sin(alpha)]; // (f, n)
        const q = vec4(Math.sin(t) * d[1], 0, -Math.sin(t) * d[0], Math.cos(t));
        const m = map.map(q);
        expect(Math.atan2(m.x, m.y)).toBeCloseTo(alpha, 10);
        expect(m.disc).toBe(t < Math.PI / 2 ? 0 : 1);
      }
    }
  });
});
