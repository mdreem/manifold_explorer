import { sightTest } from "../math/sight";
import { describe, expect, it } from "vitest";
import { aberrate, lightBoost } from "../math/boost";
import { type Mat4, identity, multiply, transformVec } from "../math/mat4";
import * as S3 from "../math/s3";
import { FLAT } from "../math/space";
import { vec4 } from "../math/vec4";
import { Cover } from "./cover";
import { type SpaceId, buildQuotient, copies, wrap } from "./quotients";

const VIEW = { fovY: 1.2, aspect: 1.6 };

/** The placed copies as sorted, rounded strings, to compare sets. */
const names = (ms: readonly Mat4[]): string[] =>
  ms.map((m) => Array.from(m, (x) => (Math.round(x * 1e3) / 1e3 || 0).toFixed(3)).join()).sort();

const CASES: [SpaceId, number, number, number][] = [
  // space, view distance, radius of what a copy holds, distance to the wall
  ["three-torus", 9, 3, 2],
  ["half-turn", 9, 3, 2],
  ["mirror-flip", 9, 3, 2],
  ["seifert-weber", 2.6, 1, 0.9964],
  ["right-angled", 2.4, 0.8, 0.8085],
];

describe("cover", () => {
  it.each(CASES)("%s: finds every copy in sight and no other", (id, distance, radius) => {
    const q = buildQuotient(id, { size: 4, p: 5 });
    const cover = new Cover(q);
    const all = copies(q, distance + radius + q.circumradius + 0.01, 100_000);
    for (let i = 0; i < 12; i++) {
      const s = q.space.curvature === 0 ? 1.9 : 0.9;
      const camera = wrap(
        q,
        multiply(
          q.space.translation(s * Math.sin(i), s * Math.sin(2 * i + 1), s * Math.cos(3 * i)),
          multiply(S3.axisRotation(2, 0, i), S3.axisRotation(2, 1, 0.7 * i)),
        ),
      ).frame;
      const view = q.space.inverse(camera);
      const test = sightTest(q.space, { ...VIEW, distance }, radius);
      const expected = all.map((c) => multiply(view, c.g)).filter((m) => test(m[12], m[13], m[14]));
      const found = cover.inSight({ ...VIEW, view, distance }, radius);
      expect(expected.length).toBeGreaterThan(5);
      expect(names(found)).toEqual(names(expected));
    }
  });

  it.each(CASES)(
    "%s: the picture is the same on both sides of a wall",
    (id, distance, radius, r) => {
      const q = buildQuotient(id, { size: 4, p: 5 });
      const cover = new Cover(q);
      const look = S3.axisRotation(2, 0, 0.3);
      const before = multiply(q.space.translation(0, 0, -(r + 0.02)), look);
      const { frame: after } = wrap(q, before);
      expect(transformVec(after, vec4(0, 0, 0, 1))).not.toEqual(
        transformVec(before, vec4(0, 0, 0, 1)),
      );
      // Also after the clean-up of rounding errors, which must keep a mirrored frame mirrored.
      const views = [before, q.space.reorthonormalize(after)].map((f) => q.space.inverse(f));
      const [a, b] = views.map((view) => names(cover.inSight({ ...VIEW, view, distance }, radius)));
      expect(a).toEqual(b);
    },
  );

  it.each(CASES)("%s: a moving observer misses nothing that is in the picture", (id, distance) => {
    const q = buildQuotient(id, { size: 4, p: 5 });
    const cover = new Cover(q);
    const v = Math.tan(VIEW.fovY / 2);
    for (const beta of [0.9, 0.5, -0.9]) {
      const boost = lightBoost([0.3, 0, -1], beta);
      const found = new Set(
        cover
          .inSight({ ...VIEW, view: identity(), distance, boost }, 0.1)
          .map((m) => names([m])[0]),
      );
      let shown = 0;
      for (const { g } of copies(q, distance, 100_000)) {
        const at = [g[12], g[13], g[14]] as const;
        if (q.space.distanceFromOrigin(transformVec(g, vec4(0, 0, 0, 1))) > distance) continue;
        const [x, y, z] = aberrate(boost, at);
        if (z >= 0 || Math.abs(y) > -z * v || Math.abs(x) > -z * v * VIEW.aspect) continue;
        shown++;
        expect(found).toContain(names([g])[0]);
      }
      if (beta > 0) expect(shown).toBeGreaterThan(2);
    }
  });

  it("a moving observer is spared what is out of the picture", () => {
    const boost = lightBoost([0.2, 0.1, -1], 0.9);
    const radius = 0.3;
    const test = sightTest(FLAT, { ...VIEW, distance: 20, boost }, radius);
    const [v, h] = [VIEW.fovY / 2, Math.atan(Math.tan(VIEW.fovY / 2) * VIEW.aspect)];
    const normals = [
      [Math.cos(h), 0, Math.sin(h)],
      [-Math.cos(h), 0, Math.sin(h)],
      [0, Math.cos(v), Math.sin(v)],
      [0, -Math.cos(v), Math.sin(v)],
    ];
    let shown = 0;
    for (let n = 0; n < 400; n++) {
      // Places all over the sky, and the edge of the ball as seen from the camera.
      const [y, a, r] = [1 - (2 * n + 1) / 400, 2.4 * n, 1 + (n % 7)];
      const s = Math.sqrt(1 - y * y);
      const c = [r * s * Math.cos(a), r * y, r * s * Math.sin(a)];
      const across = [Math.sin(a), 0, -Math.cos(a)];
      const up = [-y * Math.cos(a), s, -y * Math.sin(a)];
      const [along, out] = [1 - (radius / r) ** 2, radius * Math.sqrt(1 - (radius / r) ** 2)];
      const edge = Array.from({ length: 720 }, (_, i) => {
        const [p, q] = [out * Math.cos((i * Math.PI) / 360), out * Math.sin((i * Math.PI) / 360)];
        const at = [0, 1, 2].map((k) => along * c[k] + p * across[k] + q * up[k]);
        const seen = aberrate(boost, at as [number, number, number]);
        const l = Math.hypot(...seen);
        return seen.map((x) => x / l);
      });
      // Outside if the whole disc is beyond one of the planes that bound the view.
      const depth = Math.min(
        ...normals
          .map((m) => Math.min(...edge.map((e) => m[0] * e[0] + m[1] * e[1] + m[2] * e[2])))
          .map((d) => -d),
      );
      if (Math.abs(depth) < 1e-3) continue;
      expect(test(c[0], c[1], c[2])).toBe(depth > 0);
      if (depth > 0) shown++;
    }
    expect(shown).toBeGreaterThan(100);
    expect(shown).toBeLessThan(350);
  });

  it("counts 3/2 walls per cube side on average", () => {
    const cover = new Cover(buildQuotient("three-torus", { size: 4, p: 5 }));
    expect(cover.wallsPerUnit * 4).toBeGreaterThan(1.3);
    expect(cover.wallsPerUnit * 4).toBeLessThan(1.6);
  });
});
