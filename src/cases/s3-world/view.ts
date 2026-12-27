import { SimpleFigures } from "../../character/figures";
import { type Avatar, holdStill } from "../../character/gait";
import { METRES_PER_PHASE } from "../../ground/ground";
import { MeadowDrawer } from "../../ground/meadow";
import { eyeCamera, followCamera } from "../../ground/walk-camera";
import { type Mat4, column, identity, transformVec } from "../../math/mat4";
import { seeded } from "../../math/random";
import { SPHERICAL } from "../../math/space";
import { vec4 } from "../../math/vec4";
import { type People, PeopleLoader } from "../../people/people";
import { hexToRgb } from "../../render/colour";
import {
  InstanceWriter,
  MATERIAL_EMISSIVE,
  MATERIAL_GRID,
  MATERIAL_LIT,
} from "../../render/curved/instances";
import { type MeshData, insideOut, rock, sphere } from "../../render/curved/mesh-data";
import { CurvedRenderer, type DrawItem } from "../../render/curved/renderer";
import { MaterialsLoader } from "../../scenery/materials";
import { rockShadow, shadowOf } from "../../scenery/plant";
import { SceneryLoader } from "../../scenery/scenery";
import { houseRoof, houseWalls, treeCrown, treeTrunk } from "../../scenery/simple";
import type { S3Isometry } from "../../math/s3";
import type { CaseContext, DiagramContext, RenderTarget } from "../../shell/case";
import type { View } from "../../shell/split-world";
import { boostOf } from "../observer-boost";
import { drawWorldDiagram } from "./diagram";
import type { Land, Tree } from "./land";
import type { WorldSim } from "./sim";

/** The centre of the wall's sphere, where the sun is. */
const CENTRE = vec4(0, 0, 0, 1);
/** How far the camera behind a flyer looks down (rad). */
const FLIGHT_PITCH = 0.2;

/** What the view has on the graphics card for good. */
interface Stage {
  readonly renderer: CurvedRenderer;
  readonly people: PeopleLoader;
  readonly materials: MaterialsLoader;
  readonly scenery: SceneryLoader;
  readonly meadow: MeadowDrawer;
}

/** Draws the wall and everyone on it, and is made again where the simulation has changed it. */
export class WorldView implements View<WorldSim> {
  private stage?: Stage;
  private settings?: CaseContext["settings"];
  /** What was last put on the graphics card. */
  private land?: Land;
  private wood?: readonly Tree[];
  /** The smooth ground, the sun and the rocks; the simple houses; the simple trees. */
  private fixtures: DrawItem[] = [];
  private houses: DrawItem[] = [];
  private trees: DrawItem[] = [];
  private figures?: { readonly R: number; readonly drawer: SimpleFigures };

  init({ gpu, settings }: CaseContext): void {
    const renderer = new CurvedRenderer(gpu, { curvature: 1 });
    const materials = new MaterialsLoader(gpu);
    this.stage = {
      renderer,
      people: new PeopleLoader(gpu, renderer),
      materials,
      scenery: new SceneryLoader(gpu, renderer, materials),
      meadow: new MeadowDrawer(gpu, renderer, materials),
    };
    this.settings = settings;
  }

  render(sim: WorldSim, encoder: GPUCommandEncoder, target: RenderTarget): void {
    if (!this.stage) return;
    const { renderer, meadow } = this.stage;
    const { k, walk, land, wood } = sim;
    this.rebuild(this.stage, land, wood);
    const people = this.stage.people.get(k.people);
    const scenery = this.stage.scenery.get(k.scenery);
    const you = this.avatarOf(sim);
    const view = SPHERICAL.inverse(this.cameraOf(sim, you, people));
    const boost = boostOf(k);
    const from = { view, unit: k.R, curvature: 1, boost } as const;
    scenery?.set(from, [...land.housed, ...wood]);

    const crowd = walk.crowd.people.map((p) => ({
      person: p,
      places: [{ frame: land.ground.bodyFrame(p.pose) }],
    }));
    const yours = [{ frame: walk.body }];
    people?.set(
      from,
      { places: yours, motion: you.motion },
      crowd.map(({ person, places }) => ({ places, distance: person.phase * METRES_PER_PHASE })),
    );
    // Simple figures, unless everyone is realistic.
    const figures = this.figuresFor(renderer, k.R);
    figures.set(
      people
        ? []
        : [
            { pose: you.pose, places: yours },
            ...crowd.map(({ person, places }) => ({
              pose: walk.crowd.poseOf(person, walk.time),
              hue: person.hue,
              places,
            })),
          ],
    );
    const grass = meadow.set([{ m: identity(), brightness: 1 }], {
      space: SPHERICAL,
      unit: k.R,
      radius: Math.PI,
    });
    // Scaled by sin²ρ so the ground is equally bright for every ρ.
    const s2 = Math.sin(land.rho) ** 2;
    renderer.render(
      encoder,
      target,
      {
        view,
        fovY: (k.fov * Math.PI) / 180,
        radius: k.R,
        time: 0,
        fogColor: hexToRgb(k.fogColor),
        fogDensity: k.view === "eye" ? k.fogEye : k.fog,
        lamp: { position: transformVec(view, CENTRE), color: [0.95 * s2, 0.9 * s2, 0.8 * s2] },
        lampFloor: 0.6 * s2,
        headlight: 0.15,
        ambient: 0.22,
        figureFill: 0.3,
        antipodal: k.antipodal,
        boost,
      },
      [
        ...grass.items,
        ...this.fixtures,
        ...(scenery ? [] : [...this.houses, ...this.trees]),
        ...figures.items,
      ],
      undefined,
      [
        ...grass.drawers,
        ...(scenery ? [scenery.drawer] : []),
        ...(people ? this.stage.people.drawers : []),
      ],
    );
  }

  diagram(sim: WorldSim, d: DiagramContext): void {
    const { k, walk, land } = sim;
    const people = this.stage?.people.get(k.people);
    const agents = walk.crowd.people;
    drawWorldDiagram(d, {
      body: walk.body,
      camera: this.cameraOf(sim, this.avatarOf(sim), people),
      // In flight: the place on the wall below you, and your heading along it.
      player: walk.flying ? land.ground.settle(walk.flying as S3Isometry) : walk.pose,
      agents,
      agentPositions: agents.map((a) => column(land.ground.bodyFrame(a.pose), 3)),
      rho: land.rho,
      fovY: (k.fov * Math.PI) / 180,
    });
  }

  dispose(): void {
    if (!this.stage) return;
    this.figures?.drawer.dispose();
    this.discard([...this.fixtures, ...this.houses, ...this.trees]);
    const { people, scenery, meadow, materials, renderer } = this.stage;
    for (const part of [people, scenery, meadow, materials, renderer]) part.dispose();
  }

  /**
   * Your figure. In first person it holds still for viewers who asked for less motion, or its
   * face would swing past the camera.
   */
  private avatarOf({ k, walk }: WorldSim): Avatar {
    return this.settings?.reduceMotion && k.view === "eye" ? holdStill(walk.avatar) : walk.avatar;
  }

  private cameraOf({ k, walk }: WorldSim, you: Avatar, people: People | undefined): Mat4 {
    if (k.view === "eye") return eyeCamera(walk.place, walk.body, walk.pitch, you, people);
    const pitch = walk.flying ? FLIGHT_PITCH : walk.pitch;
    return followCamera(walk.place, walk.body, pitch, k.camDistance);
  }

  private rebuild(stage: Stage, land: Land, wood: readonly Tree[]): void {
    if (land !== this.land) this.rebuildLand(stage, land);
    if (wood !== this.wood) this.rebuildTrees(stage, land, wood);
    // Trees are planted again on every new land, so this is always done after both.
    if (land !== this.land || wood !== this.wood) {
      const shadows = [...[...land.housed, ...wood].map(shadowOf), ...land.rocks.map(rockShadow)];
      if (land.terrain) stage.meadow.setLook(land.terrain, shadows);
    }
    this.land = land;
    this.wood = wood;
  }

  private rebuildLand(stage: Stage, { R, rho, terrain, housed, rocks }: Land): void {
    this.discard([...this.fixtures, ...this.houses]);
    this.fixtures = [];
    stage.meadow.setMesh(terrain?.mesh());
    if (!terrain)
      this.fixtures.push(
        this.item(stage, insideOut(sphere(rho, 128, 256)), MATERIAL_GRID, [
          { frame: identity(), colour: [0.33, 0.55, 0.3] },
        ]),
      );
    // The sun at the centre lights the whole wall equally: day everywhere.
    if (rho * R > 4)
      this.fixtures.push(
        this.item(stage, sphere(Math.min(1.5, 0.3 * rho * R) / R, 12, 18), MATERIAL_EMISSIVE, [
          { frame: identity(), colour: [1, 0.92, 0.7] },
        ]),
      );
    this.fixtures.push(
      this.item(
        stage,
        rock(0.5 / R, seeded(3)),
        MATERIAL_LIT,
        rocks.map((frame) => ({ frame, colour: [0.55, 0.53, 0.5] })),
      ),
    );
    this.houses = [
      this.item(
        stage,
        houseWalls(4, 5, 2.6, R),
        MATERIAL_LIT,
        housed.map((h) => ({ frame: h.frame, colour: h.walls })),
      ),
      this.item(
        stage,
        houseRoof(4, 5, 2.6, R),
        MATERIAL_LIT,
        housed.map((h) => ({ frame: h.frame, colour: h.roof })),
      ),
    ];
  }

  private rebuildTrees(stage: Stage, { R }: Land, wood: readonly Tree[]): void {
    this.discard(this.trees);
    this.trees = [
      this.item(
        stage,
        treeTrunk(5, R),
        MATERIAL_LIT,
        wood.map(({ frame }) => ({ frame, colour: [0.4, 0.28, 0.18] })),
      ),
      this.item(
        stage,
        treeCrown(5, R),
        MATERIAL_LIT,
        wood.map((t) => ({ frame: t.frame, colour: t.crown })),
      ),
    ];
  }

  /** One mesh in several places. */
  private item(
    { renderer }: Stage,
    mesh: MeshData,
    material: number,
    copies: readonly { readonly frame: Mat4; readonly colour: readonly number[] }[],
  ): DrawItem {
    const writer = new InstanceWriter();
    for (const { frame, colour } of copies) writer.push(frame, colour, material);
    const instances = renderer.createInstances(Math.max(1, writer.count));
    instances.write(writer.build());
    return { mesh: renderer.createMesh(mesh), instances };
  }

  private discard(items: readonly DrawItem[]): void {
    for (const { mesh, instances } of items) {
      this.stage!.renderer.destroyMesh(mesh);
      instances.destroy();
    }
  }

  /** The figures depend on the scale alone, so a change of ρ leaves them be. */
  private figuresFor(renderer: CurvedRenderer, R: number): SimpleFigures {
    if (this.figures?.R !== R) {
      this.figures?.drawer.dispose();
      this.figures = { R, drawer: new SimpleFigures(renderer, SPHERICAL, R) };
    }
    return this.figures.drawer;
  }
}
