import { EYE_POINT, characterPieces } from "../../character/character";
import { type Mat4, identity, multiply } from "../../math/mat4";
import { acrossPicture } from "../../math/picture";
import { rotationTowards } from "../../math/space";
import { PeopleLoader } from "../../people/people";
import { Cover } from "../../quotient/cover";
import { type Copy, copies } from "../../quotient/quotients";
import { restDirection } from "../../relativity/observer";
import { hexToRgb } from "../../render/colour";
import {
  FLOATS_PER_INSTANCE,
  MATERIAL_EMISSIVE,
  MATERIAL_LIT,
} from "../../render/curved/instances";
import {
  type MeshData,
  ball,
  fromEuclideanIn,
  geodesicTube,
  joined,
} from "../../render/curved/mesh-data";
import { CurvedRenderer, type DrawItem } from "../../render/curved/renderer";
import type { CaseContext, DiagramContext, RenderTarget } from "../../shell/case";
import type { View } from "../../shell/split-world";
import { boostOf, boostVelocity } from "../observer-boost";
import type { Cell } from "./cell";
import { drawClosedDiagram } from "./diagram";
import { findInSight, reachOf } from "./in-sight";
import type { ClosedSim } from "./sim";

/** One colour per pair of glued faces, as in gr_raytracer's domain lattices. */
const PAIR_COLOURS = [
  [0.92, 0.31, 0.24],
  [0.35, 0.82, 0.35],
  [0.31, 0.55, 0.96],
  [0.94, 0.67, 0.24],
  [0.75, 0.39, 0.9],
  [0.27, 0.8, 0.8],
] as const;
const FLAG_COLOUR = [0.98, 0.9, 0.35] as const;
const HUB_COLOUR = [0.95, 0.95, 0.95] as const;
/** gr_raytracer's flag direction (0.62, 0.48, 0.62), in our axes (x, −y, −z). */
const FLAG_DIRECTION = [0.62, -0.48, -0.62] as const;
/** The rods of near and of far copies: pieces along them, and sides. */
const DETAIL = { near: [24, 10], far: [4, 6] } as const;

/** Part of the lattice, for near or for far copies; or of you. */
type Part = "near" | "far" | "you";

interface Item extends DrawItem {
  readonly part: Part;
  readonly colour: readonly number[];
  readonly material: number;
}

/** What the view has on the graphics card for good. */
interface Stage {
  readonly renderer: CurvedRenderer;
  readonly people: PeopleLoader;
}

/** What it has there for one universe, until a knob changes that. */
interface Built {
  readonly cell: Cell;
  readonly thickness: number;
  readonly cover: Cover;
  /** Within this distance of the middle lies all of the lattice in one copy (model units). */
  readonly latticeRadius: number;
  readonly items: readonly Item[];
}

/** Draws every object once per copy of the cell in sight. */
export class ClosedView implements View<ClosedSim> {
  private stage?: Stage;
  private built?: Built;
  private settings?: CaseContext["settings"];
  /** The copies around the cell, for the map. */
  private around?: { readonly cell: Cell; readonly copies: readonly Copy[] };
  private data = new Float32Array(0);

  init({ gpu, settings }: CaseContext): void {
    const renderer = new CurvedRenderer(gpu);
    this.settings = settings;
    this.stage = { renderer, people: new PeopleLoader(gpu, renderer) };
  }

  private build({ cell, k: { thickness } }: ClosedSim, r: CurvedRenderer): Built {
    const old = this.built;
    if (old?.cell === cell && old.thickness === thickness) return old;
    this.drop(r);
    const { quotient, unit, spokes, inradius } = cell;
    const { space } = quotient;
    const items: Item[] = [];
    const add = (
      part: Part,
      mesh: MeshData,
      colour: readonly number[],
      material = MATERIAL_LIT,
    ): void => {
      const instances = r.createInstances();
      items.push({ mesh: r.createMesh(mesh), instances, colour, material, part });
    };

    const rod = thickness / 2 / unit;
    const flag = rotationTowards(FLAG_DIRECTION);
    for (const part of ["near", "far"] as const) {
      const [along, sides] = DETAIL[part];
      const tube = (length: number, radius: number, model: Mat4) => ({
        mesh: geodesicTube(space, length, radius, along, sides),
        model,
      });
      // One mesh per colour, so a copy needs few instances.
      PAIR_COLOURS.forEach((colour, i) => {
        const rods = spokes.filter((s) => s.pair % PAIR_COLOURS.length === i);
        if (rods.length > 0)
          add(part, joined(rods.map((s) => tube(s.length, rod, s.model))), colour);
      });
      add(part, joined([tube(0.3 * inradius, rod * 1.3, flag)]), FLAG_COLOUR);
      add(part, ball(space, rod * 2.5, sides, sides + 6), HUB_COLOUR, MATERIAL_EMISSIVE);
    }
    // You as the simple figure (the gr_raytracer character).
    for (const piece of characterPieces) {
      const pos = Array.from(piece.positions, (x) => x / unit);
      add("you", fromEuclideanIn(space, pos, piece.normals, piece.indices), piece.colour);
    }
    const cover = old?.cell === cell ? old.cover : new Cover(quotient);
    return (this.built = { cell, thickness, cover, latticeRadius: inradius + 3 * rod, items });
  }

  private drop(r: CurvedRenderer): void {
    for (const { mesh, instances } of this.built?.items ?? []) {
      r.destroyMesh(mesh);
      instances.destroy();
    }
    this.built = undefined;
  }

  render(sim: ClosedSim, encoder: GPUCommandEncoder, target: RenderTarget): void {
    if (!this.stage) return;
    const { renderer, people: loader } = this.stage;
    const { k, cell, camera, time } = sim;
    const { quotient, unit } = cell;
    const { space } = quotient;
    const { cover, latticeRadius, items } = this.build(sim, renderer);
    const boost = boostOf(k);

    // You float, breathing; the camera is at your eyes, so the figure hangs below it.
    const people = k.self ? loader.get(k.people) : undefined;
    const motion = { distance: 0, walk: 0, time: this.settings?.reduceMotion ? 0 : time };
    const [ex, ey, ez] = people?.eye(motion) ?? EYE_POINT;
    const you = multiply(camera, space.translation(-ex / unit, -ey / unit, -ez / unit));
    const seen = findInSight(sim, cover, latticeRadius, you, target.width / target.height);
    people?.set(
      { view: identity(), unit, curvature: space.curvature, boost },
      { places: seen.you, motion },
    );

    const lit = (frame: Mat4) => ({ frame, brightness: 1 });
    const places = {
      near: seen.near.map(lit),
      far: seen.far.map(lit),
      you: people ? [] : seen.you,
    };
    const draw: DrawItem[] = [];
    for (const item of items) {
      const at = places[item.part];
      if (at.length === 0) continue;
      this.write(item, at);
      draw.push(item);
    }

    const reach = reachOf(sim);
    const finite = !Number.isFinite(reach);
    renderer.render(
      encoder,
      target,
      {
        // The instances carry the view already.
        view: identity(),
        fovY: (k.fov * Math.PI) / 180,
        radius: unit,
        time,
        fogColor: hexToRgb(k.fogColor),
        fogDensity: k.fog,
        // Dimming by distance, not by a count of walls per copy: the count starts at the camera's
        // cell, so every copy would change brightness when you cross a wall.
        dimming: -Math.log(k.wallFade) * cover.wallsPerUnit,
        endDistance: finite ? undefined : reach,
        headlight: 0.85,
        ambient: 0.15,
        // With −1 in the group the antipodal images are copies already.
        antipodal: !quotient.containsAntipode,
        curvature: space.curvature,
        boost,
        maxDistance: finite ? 2 * Math.PI : reach + 2 * latticeRadius,
      },
      draw,
      undefined,
      people && loader.drawers,
    );
  }

  private write(item: Item, at: readonly { frame: Mat4; brightness: number }[]): void {
    const needed = at.length * FLOATS_PER_INSTANCE;
    if (this.data.length < needed) this.data = new Float32Array(2 * needed);
    at.forEach(({ frame, brightness }, i) => {
      const off = i * FLOATS_PER_INSTANCE;
      this.data.set(frame, off);
      for (let j = 0; j < 3; j++) this.data[off + 16 + j] = item.colour[j] * brightness;
      this.data[off + 19] = item.material;
    });
    item.instances.write(this.data, at.length);
  }

  diagram({ k, cell, camera }: ClosedSim, d: DiagramContext): void {
    const { quotient } = cell;
    const flat = quotient.space.curvature === 0;
    if (this.around?.cell !== cell)
      this.around = { cell, copies: copies(quotient, flat ? 4 * k.size : 3.5) };
    // The slice of the map goes through the camera's right and ahead.
    const eye = [
      [1, 0, 0],
      [0, 1, 0],
    ];
    const lens = { fovY: (k.fov * Math.PI) / 180, aspect: d.aspect };
    const ways = acrossPicture(eye, [0, 1, 0], lens, 33).map((way): [number, number] => {
      const [right, , back] = restDirection(boostVelocity(k), way);
      const l = Math.hypot(right, back);
      return [right / l, -back / l];
    });
    drawClosedDiagram(d, quotient, camera, this.around.copies, flat ? 2.5 * k.size : 1, ways);
  }

  dispose(): void {
    if (!this.stage) return;
    this.drop(this.stage.renderer);
    this.stage.people.dispose();
    this.stage.renderer.dispose();
  }
}
