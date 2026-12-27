import { FLOATS_PER_INSTANCE } from "../../render/curved/instances";
import { describe, expect, it } from "vitest";
import { identity, orthogonalityError } from "../../math/mat4";
import { FLOATS_PER_VERTEX } from "../../render/curved/mesh-data";
import { type Vec4, cross3, dot } from "../../math/vec4";
import { sceneToObj } from "./export";
import { SCENES, type SceneId, buildScene } from "./scenes";

const params = {
  rodRadius: 0.006,
  knotP: 2,
  knotQ: 3,
  hopfRings: 3,
  hopfFibres: 6,
  dustCount: 40,
  dustSize: 0.02,
};

describe("S³ flight scenes", () => {
  for (const id of Object.values(SCENES) as SceneId[]) {
    it(`${id}: meshes lie on S³ and instances are isometries`, () => {
      const scene = buildScene(id, params);
      expect(orthogonalityError(scene.start)).toBeLessThan(1e-9);
      for (const o of scene.objects) {
        const v = o.mesh.vertices;
        for (let k = 0; k < v.length; k += FLOATS_PER_VERTEX * 17) {
          expect(Math.hypot(v[k], v[k + 1], v[k + 2], v[k + 3])).toBeCloseTo(1, 5);
          const d =
            v[k] * v[k + 4] + v[k + 1] * v[k + 5] + v[k + 2] * v[k + 6] + v[k + 3] * v[k + 7];
          expect(Math.abs(d)).toBeLessThan(1e-5);
        }
        for (let i = 0; i < o.instances.length; i += FLOATS_PER_INSTANCE) {
          const m = Float64Array.from(o.instances.subarray(i, i + 16));
          expect(orthogonalityError(m)).toBeLessThan(1e-5);
        }
      }
    });
  }
});

describe("export to gr_raytracer", () => {
  it("puts what the camera looks at (−z) on gr_raytracer's +z axis", () => {
    // One small sphere straight ahead, at distance 0.5, and its OBJ in the chart.
    const scene = buildScene("lamp", { ...params, dustCount: 0 });
    const ahead = new Float32Array(scene.objects[scene.objects.length - 1].instances);
    const m = identity();
    // Columns (right, up, back, position): place the sphere at exp(−0.5·e_z).
    m.set([0, 0, Math.cos(0.5), Math.sin(0.5)], 8);
    m.set([0, 0, -Math.sin(0.5), Math.cos(0.5)], 12);
    ahead.set(m, 0);
    const { obj } = sceneToObj(
      {
        ...scene,
        objects: [{ mesh: scene.objects[scene.objects.length - 1].mesh, instances: ahead }],
      },
      identity(),
    );
    const vs = obj
      .split("\n")
      .filter((l) => l.startsWith("v "))
      .map((l) => l.split(" ").slice(1).map(Number));
    const mean = [0, 1, 2].map((i) => vs.reduce((s, v) => s + v[i], 0) / vs.length);
    expect(mean[0]).toBeCloseTo(0, 2);
    expect(mean[1]).toBeCloseTo(0, 2);
    expect(mean[2]).toBeCloseTo(Math.tan(0.25), 2);
  });
});

describe("the scenes' parts", () => {
  it("are turned but never mirrored", () => {
    for (const id of Object.values(SCENES) as SceneId[])
      for (const { instances } of buildScene(id, params).objects)
        for (let i = 0; i < instances.length; i += FLOATS_PER_INSTANCE) {
          const [a, b, c, p] = [0, 4, 8, 12].map((n) =>
            Float64Array.from(instances.subarray(i + n, i + n + 4)),
          ) as unknown as [Vec4, Vec4, Vec4, Vec4];
          expect(dot(cross3(b, c, p), a)).toBeCloseTo(-1, 5);
        }
  });

  it("make a link of separate knots when p and q share a divisor", () => {
    const knots = (knotP: number, knotQ: number) =>
      buildScene("clifford", { ...params, knotP, knotQ }).lines!.slice(0, -2);
    expect(knots(2, 3)).toHaveLength(1);
    const three = knots(6, 3);
    expect(three).toHaveLength(3);
    // No point of one lies on another.
    const apart = three[0].points.map((a) =>
      Math.min(...three[1].points.map((b) => Math.acos(Math.min(1, dot(a, b))))),
    );
    expect(Math.min(...apart)).toBeGreaterThan(0.1);
  });
});
