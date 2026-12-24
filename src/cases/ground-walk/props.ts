import type { Surface } from "../../ground/frame-ground";
import { seeded } from "../../ground/ground";
import type { Shadow, Terrain } from "../../ground/terrain";
import { type Mat4, column, multiply } from "../../math/mat4";
import type { Vec4 } from "../../math/vec4";
import { rock } from "../../render/curved/mesh-data";
import { MATERIAL_LIT, hsv } from "../s3-flight/scenes";
import { houseRoof, houseWalls, treeCrown, treeTrunk } from "../s3-world/props";
import { plantHouses, plantTrees, rockShadow, shadowOf } from "../../scenery/plant";
import type { Planted } from "../../scenery/scenery";
import type { Prop } from "./walk-case";

/**
 * Trees, houses and rocks for one fundamental domain of a ground of `areaM2` square metres,
 * placed by the surface, keeping a clearing around the start point. The trees and houses come
 * twice: as `planted`, and as simple props for where the realistic ones are not drawn. They stand
 * on the bumps of the terrain, which leaves the ground around the houses level.
 */
export function scatterProps(
  surface: Surface,
  start: Mat4,
  R: number,
  areaM2: number,
  clearingM: number,
  terrainAround: (houses: readonly Vec4[]) => Terrain | undefined,
): { props: Prop[]; planted: Planted[]; terrain?: Terrain; shadows: Shadow[] } {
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
  const plot = {
    place,
    distance: (a: Mat4, b: Mat4): number => {
      const m = multiply(space.inverse(a), b);
      return space.distanceFromOrigin(column(m, 3)) * R;
    },
  };
  const nHouses = Math.min(20, Math.round(areaM2 / 400));
  const nTrees = Math.min(120, Math.round(areaM2 / 40));
  const housed = plantHouses(nHouses, plot, start, seeded(21));
  const wooded = plantTrees(nTrees, plot, housed, seeded(22));
  const terrain = terrainAround(housed.map((h) => column(h.frame, 3)));
  const stand = (f: Mat4): Mat4 => terrain?.stand(f) ?? f;
  const trees = wooded.map((t) => stand(t.frame));
  const houses = housed.map((h) => stand(h.frame));
  const rocks = Array.from({ length: Math.min(80, Math.round(areaM2 / 90)) }, () => stand(place()));
  const crowns = trees.map(() => hsv(0.25 + 0.1 * rnd(), 0.6, 0.35 + 0.25 * rnd()));
  const walls = houses.map(() => hsv(0.08 + 0.05 * rnd(), 0.25, 0.85));
  const roofs = houses.map(() => hsv(0.02 * rnd(), 0.6, 0.55));
  const same = (n: number, c: readonly number[]) => Array.from({ length: n }, () => c);
  // Rocks sit a little into the ground so their round bottoms do not float.
  const sink = space.translation(0, -0.15 / R, 0);
  const props: Prop[] = [
    {
      simple: true,
      mesh: treeTrunk(5, R, space),
      models: trees,
      colours: same(trees.length, [0.4, 0.28, 0.18]),
      material: MATERIAL_LIT,
    },
    {
      simple: true,
      mesh: treeCrown(5, R, space),
      models: trees,
      colours: crowns,
      material: MATERIAL_LIT,
    },
    {
      simple: true,
      mesh: houseWalls(4, 5, 2.6, R, space),
      models: houses,
      colours: walls,
      material: MATERIAL_LIT,
    },
    {
      simple: true,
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
  const planted = [...housed, ...wooded];
  return {
    props,
    planted: planted.map((p) => ({ ...p, frame: stand(p.frame) })),
    terrain,
    shadows: [...planted.map(shadowOf), ...rocks.map(rockShadow)],
  };
}
