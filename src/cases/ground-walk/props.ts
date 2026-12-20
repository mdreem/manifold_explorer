import type { Surface } from "../../ground/frame-ground";
import { seeded } from "../../ground/ground";
import { type Mat4, multiply } from "../../math/mat4";
import { rock } from "../../render/curved/mesh-data";
import { MATERIAL_LIT, hsv } from "../s3-flight/scenes";
import { houseRoof, houseWalls, treeCrown, treeTrunk } from "../s3-world/props";
import type { Prop } from "./walk-case";

/**
 * Trees, houses and rocks for one fundamental domain of a ground of `areaM2` square metres,
 * placed by the surface, keeping a clearing around the start point.
 */
export function scatterProps(
  surface: Surface,
  R: number,
  areaM2: number,
  clearingM: number,
): Prop[] {
  const space = surface.space;
  const rnd = seeded(9);
  const place = (): Mat4 => {
    for (;;) {
      const f = surface.place(rnd);
      if (
        space.distanceFromOrigin([f[12], f[13], f[14], f[15]] as unknown as Float64Array) * R >
        clearingM
      )
        return f;
    }
  };
  const trees = Array.from({ length: Math.min(120, Math.round(areaM2 / 40)) }, place);
  const houses = Array.from({ length: Math.min(20, Math.round(areaM2 / 400)) }, place);
  const rocks = Array.from({ length: Math.min(80, Math.round(areaM2 / 90)) }, place);
  const crowns = trees.map(() => hsv(0.25 + 0.1 * rnd(), 0.6, 0.35 + 0.25 * rnd()));
  const walls = houses.map(() => hsv(0.08 + 0.05 * rnd(), 0.25, 0.85));
  const roofs = houses.map(() => hsv(0.02 * rnd(), 0.6, 0.55));
  const same = (n: number, c: readonly number[]) => Array.from({ length: n }, () => c);
  // Rocks sit a little into the ground so their round bottoms do not float.
  const sink = space.translation(0, -0.15 / R, 0);
  return [
    {
      mesh: treeTrunk(5, R, space),
      models: trees,
      colours: same(trees.length, [0.4, 0.28, 0.18]),
      material: MATERIAL_LIT,
    },
    { mesh: treeCrown(5, R, space), models: trees, colours: crowns, material: MATERIAL_LIT },
    {
      mesh: houseWalls(4, 5, 2.6, R, space),
      models: houses,
      colours: walls,
      material: MATERIAL_LIT,
    },
    {
      mesh: houseRoof(4, 5, 2.6, R, space),
      models: houses,
      colours: roofs,
      material: MATERIAL_LIT,
    },
    {
      mesh: rock(0.5 / R, seeded(3), space),
      models: rocks.map((m) => multiply(m, sink)),
      colours: same(rocks.length, [0.55, 0.53, 0.5]),
      material: MATERIAL_LIT,
    },
  ];
}
