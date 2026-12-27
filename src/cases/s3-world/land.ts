import { spaceWaves } from "../../ground/relief";
import {
  SphereWall,
  type Vec3,
  type WallPose,
  cross,
  norm3,
  turn,
  wallFrame,
} from "../../ground/sphere-wall";
import { Terrain, sphereChart } from "../../ground/terrain";
import { type Mat4, column } from "../../math/mat4";
import { seeded } from "../../math/random";
import * as S3 from "../../math/s3";
import { SPHERICAL } from "../../math/space";
import { type Rgb, hsv } from "../../render/colour";
import type { Planted } from "../../scenery/look";
import { type Plot, layStones, plantHouses, plantTrees } from "../../scenery/plant";

/** Default trees per 1000 m² of wall (one per 25 m²). */
export const TREE_DENSITY = 40;
/** Default houses per 1000 m² of wall, and the most there are, whatever the world's size. */
export const HOUSE_DENSITY = 4;
export const MAX_HOUSES = 40;
/** Upper bound on trees, whatever the density and world size. */
export const MAX_TREES = 2000;
const MAX_ROCKS = 150;
/** Room (m) kept free of everything around the start. */
const CLEARING = 8;

/** Where you stand at first. */
export const START: WallPose = { u: [0, 0, 1], t: [1, 0, 0], h: 0 };

/** Area of the wall, the sphere of radius ρ in an S³ of radius R. */
export function wallArea(R: number, rho: number): number {
  return 4 * Math.PI * (R * Math.sin(rho)) ** 2;
}

/** How many trees to plant for a wall area (m²) and a density (per 1000 m²). */
export function treeCount(area: number, density: number): number {
  return Math.max(0, Math.min(MAX_TREES, Math.floor((area * density) / 1000)));
}

/** How many houses to build for a wall area (m²) and a density (per 1000 m²). */
export function houseCount(area: number, density: number): number {
  return Math.ceil(Math.max(0, Math.min(MAX_HOUSES, (area * density) / 1000)));
}

/** Uniform random places on the wall outside the clearing. */
function plotOf(R: number, rho: number, rnd: () => number): Plot {
  const clearing = Math.cos(Math.min(Math.PI / 4, CLEARING / (R * Math.sin(rho))));
  return {
    place() {
      let z = 2 * rnd() - 1;
      while (z > clearing) z = 2 * rnd() - 1;
      const a = 2 * Math.PI * rnd();
      const s = Math.sqrt(1 - z * z);
      const u: Vec3 = [s * Math.cos(a), s * Math.sin(a), z];
      const pose: WallPose = { u, t: norm3(cross(u, [0.3, 0.7, 0.2])), h: 0 };
      turn(pose, 2 * Math.PI * rnd());
      return wallFrame(pose, rho);
    },
    distance: (a, b) =>
      R * S3.distance(S3.framePosition(a as S3.S3Isometry), S3.framePosition(b as S3.S3Isometry)),
  };
}

/** What gives a land its shape. */
export interface LandShape {
  /** Radius of the 3-sphere (m), and of the wall in it (rad). */
  readonly R: number;
  readonly rho: number;
  /** Houses per 1000 m². */
  readonly houses: number;
  /** Height of the highest bumps (m), or undefined for the smooth ground. */
  readonly bumps: number | undefined;
}

/** The wall, and what stands on it for good. The trees come on their own: see `woodOn`. */
export interface Land extends LandShape {
  readonly ground: SphereWall;
  readonly terrain?: Terrain;
  readonly housed: readonly (Planted & { readonly walls: Rgb; readonly roof: Rgb })[];
  readonly stones: readonly Planted[];
}

export function landOf(shape: LandShape): Land {
  const { R, rho, houses, bumps } = shape;
  const area = wallArea(R, rho);
  const rnd = seeded(9);
  const plot = plotOf(R, rho, rnd);
  const planted = plantHouses(houseCount(area, houses), plot, wallFrame(START, rho), seeded(21));
  const chart = sphereChart(SPHERICAL, R, rho, spaceWaves);
  const terrain =
    bumps === undefined
      ? undefined
      : new Terrain(
          chart,
          bumps,
          planted.map((h) => column(h.frame, 3)),
        );
  const housed = planted.map((h) => ({
    ...h,
    walls: hsv(0.08 + 0.05 * rnd(), 0.25, 0.85),
    roof: hsv(0.02 * rnd(), 0.6, 0.55),
  }));
  const rocks: Mat4[] = [];
  for (let i = 0; i < Math.min(MAX_ROCKS, area / 60); i++) {
    const place = plot.place();
    rocks.push(terrain?.stand(place) ?? place);
  }
  return {
    ...shape,
    ground: new SphereWall(rho, terrain),
    terrain,
    housed,
    stones: layStones(rocks, seeded(23)),
  };
}

export type Tree = Planted & { readonly crown: Rgb };

/** The trees of a land. They have their own seed, so their number changes nothing else. */
export function woodOn(land: Land, density: number): readonly Tree[] {
  const { R, rho, terrain, housed } = land;
  const rnd = seeded(7);
  const n = treeCount(wallArea(R, rho), density);
  return plantTrees(n, plotOf(R, rho, rnd), housed, seeded(22)).map((t) => ({
    ...t,
    frame: terrain?.stand(t.frame) ?? t.frame,
    crown: hsv(0.25 + 0.1 * rnd(), 0.6, 0.35 + 0.25 * rnd()),
  }));
}
