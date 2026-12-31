import { SimpleFigures } from "../../character/figures";
import { type Avatar, holdStill } from "../../character/gait";
import { METRES_PER_PHASE } from "../../ground/ground";
import { MeadowDrawer } from "../../ground/meadow";
import { EYE_HEIGHT, LEVEL, eyeCamera, followCamera } from "../../ground/walk-camera";
import { type Mat4, identity, multiply, transformVec } from "../../math/mat4";
import { acrossPicture, fromCamera } from "../../math/picture";
import type { Space } from "../../math/space";
import type { Vec4 } from "../../math/vec4";
import { type People, PeopleLoader } from "../../people/people";
import { hexToRgb } from "../../render/colour";
import { FLOATS_PER_INSTANCE } from "../../render/curved/instances";
import { FLOATS_PER_VERTEX, type MeshData } from "../../render/curved/mesh-data";
import { CurvedRenderer, type DrawItem } from "../../render/curved/renderer";
import { restDirection } from "../../relativity/observer";
import { MaterialsLoader } from "../../scenery/materials";
import { SceneryLoader } from "../../scenery/scenery";
import type { CaseContext, DiagramContext, RenderTarget } from "../../shell/case";
import { type Axes, norm3 } from "../../shell/motion";
import type { View } from "../../shell/split-world";
import { boostOf, boostVelocity } from "../observer-boost";
import { drawGroundMap } from "./diagram";
import { InSight } from "./in-sight";
import { type GroundWalk, farPlane } from "./sim";
import type { GroundLook, Prop, WorldSetup } from "./world";

/** The axes of a camera that looks down by this angle: right, up, back. */
const nodded = (pitch: number): Axes => {
  const [c, s] = [Math.cos(pitch), Math.sin(pitch)];
  return [
    [1, 0, 0],
    [0, c, -s],
    [0, s, c],
  ];
};

/** Everything of a tree or house, and of a person, is within so many metres of its foot. */
const THING_RADIUS = 9;
const PERSON_RADIUS = 2.5;

/** What the view has on the graphics card for good. */
interface Stage {
  readonly renderer: CurvedRenderer;
  readonly people: PeopleLoader;
  readonly materials: MaterialsLoader;
  readonly scenery: SceneryLoader;
  readonly meadow: MeadowDrawer;
}

interface PropDraw extends DrawItem {
  readonly prop: Prop;
  /** Everything in the mesh is within this distance (units) of its origin. */
  readonly radius: number;
}

/** What it has there for one world, until a knob changes that. */
interface Built {
  readonly world: WorldSetup;
  readonly props: readonly PropDraw[];
  readonly figures: SimpleFigures;
  /** How far the bumpy ground reaches from its middle (units). */
  readonly groundRadius: number;
}

/** The largest distance of a vertex from the mesh's origin. */
function meshRadius({ vertices: v }: MeshData, space: Space): number {
  let r = 0;
  for (let i = 0; i < v.length; i += FLOATS_PER_VERTEX)
    r = Math.max(r, space.distanceFromOrigin(v.subarray(i, i + 4) as unknown as Vec4));
  return r;
}

function inRange({ range }: Prop, m: Mat4): boolean {
  if (!range) return true;
  const d = Math.hypot(m[12], m[13], m[14]);
  return d >= range.from && d < range.to;
}

/** Draws a ground, its props and everyone on it, once per copy of the domain in sight. */
export class GroundWalkView implements View<GroundWalk> {
  private stage?: Stage;
  private built?: Built;
  private settings?: CaseContext["settings"];
  private readonly inSight = new InSight();
  private data = new Float32Array(0);

  constructor(private readonly made: GroundLook) {}

  init({ gpu, settings }: CaseContext): void {
    const renderer = new CurvedRenderer(gpu, { curvature: this.made.curvature });
    const materials = new MaterialsLoader(gpu);
    this.stage = {
      renderer,
      people: new PeopleLoader(gpu, renderer),
      materials,
      scenery: new SceneryLoader(gpu, renderer, materials, {
        kinds: ["tree", "house", "stone"],
        footing: this.made.footing,
      }),
      meadow: new MeadowDrawer(gpu, renderer, materials),
    };
    this.settings = settings;
  }

  render(sim: GroundWalk, encoder: GPUCommandEncoder, target: RenderTarget): void {
    if (!this.stage) return;
    const { renderer, meadow } = this.stage;
    const { k, walk, world } = sim;
    const built = this.buildFor(this.stage, world);
    const { space } = world.surface;
    const { ground, unit } = walk.place;
    const people = this.stage.people.get(k.people);
    const scenery = this.stage.scenery.get(k.scenery);
    const you = this.avatarOf(sim);
    const view = space.inverse(this.cameraOf(sim, you, people));
    const boost = boostOf(k);
    const fovY = (k.fov * Math.PI) / 180;
    const sight = { view, fovY, aspect: target.width / target.height, boost };
    const { inSight } = this;
    inSight.begin(
      space,
      { ...sight, distance: world.endDistance ?? Infinity },
      world.copies(sight),
    );
    // Everything is given to the renderer in camera coordinates already.
    const from = { view: identity(), unit, curvature: space.curvature, boost };

    scenery?.set(
      from,
      world.planted.flatMap(({ look, frame }) =>
        inSight.placesOf(frame, THING_RADIUS / unit).map((p) => ({ look, ...p })),
      ),
    );
    const props = built.props.filter((p) => !(scenery && p.prop.simple));
    for (const p of props) this.setProp(p);
    const grass = meadow.set(inSight.copiesWithin(built.groundRadius), {
      space,
      unit,
      radius: built.groundRadius,
    });

    const places = (frame: Mat4) => inSight.placesOf(frame, PERSON_RADIUS / unit);
    const yours = places(walk.body);
    const crowd = walk.crowd.people.map((person) => ({
      person,
      places: places(ground.bodyFrame(person.pose)),
    }));
    people?.set(
      from,
      { places: yours, motion: you.motion },
      crowd.map(({ person, places }) => ({ places, distance: person.phase * METRES_PER_PHASE })),
    );
    built.figures.set(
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

    renderer.render(
      encoder,
      target,
      {
        view: identity(),
        fovY,
        radius: unit,
        time: walk.time,
        fogColor: hexToRgb(k.fogColor),
        fogDensity: k.fog,
        dimming: world.dimming,
        endDistance: world.endDistance,
        lamp: world.lamp && {
          position: transformVec(view, world.lamp.position),
          color: world.lamp.colour,
          atInfinity: true,
        },
        headlight: 0.25,
        ambient: 0.3,
        figureFill: 0.2,
        antipodal: false,
        curvature: space.curvature,
        maxDistance: farPlane(sim),
        boost,
      },
      [...grass.items, ...props, ...built.figures.items],
      undefined,
      [
        ...grass.drawers,
        ...(scenery ? [scenery.drawer] : []),
        ...(people ? this.stage.people.drawers : []),
      ],
    );
  }

  diagram({ k, walk, world }: GroundWalk, d: DiagramContext): void {
    const { flying, pose } = walk;
    const below = flying ? world.surface.settle(flying) : pose;
    // The camera's axes in the frame of someone who stands below it: right, up, back.
    let axes = nodded(k.view === "eye" ? walk.pitch - LEVEL : walk.pitch);
    if (flying) {
      const m = multiply(world.surface.space.inverse(below.frame), flying);
      axes = [0, 4, 8].map((i) => norm3([m[i], m[i + 1], m[i + 2]])) as Axes;
    }
    const lens = { fovY: (k.fov * Math.PI) / 180, aspect: d.aspect };
    const ways = acrossPicture(axes, [0, 1, 0], lens, 17).map((way): [number, number] => {
      const [right, , back] = fromCamera(axes, restDirection(boostVelocity(k), way));
      return [right, -back];
    });
    drawGroundMap(d, world, below.frame, walk.crowd.people, ways);
  }

  dispose(): void {
    if (!this.stage) return;
    this.discard(this.stage);
    const { people, scenery, meadow, materials, renderer } = this.stage;
    for (const part of [people, scenery, meadow, materials, renderer]) part.dispose();
  }

  /**
   * Your figure. In first person it holds still for viewers who asked for less motion, or its
   * face would swing past the camera.
   */
  private avatarOf({ k, walk }: GroundWalk): Avatar {
    return this.settings?.reduceMotion && k.view === "eye" ? holdStill(walk.avatar) : walk.avatar;
  }

  private cameraOf({ k, walk }: GroundWalk, you: Avatar, people: People | undefined): Mat4 {
    const { place, body, pitch, flying } = walk;
    const { ground, unit } = place;
    if (!flying)
      return k.view === "eye"
        ? eyeCamera(place, body, pitch, you, people)
        : followCamera(place, body, pitch, k.camDistance);
    // You fly by turning your body, so the camera looks where that does. There may be a floor
    // on every side, so the camera behind you does not keep clear of it.
    const moved = (frame: Mat4, [x, y, z]: readonly number[]): Mat4 =>
      multiply(frame, ground.space.translation(x / unit, y / unit, z / unit));
    if (k.view === "eye") return moved(body, people?.eye(you.motion) ?? [0, EYE_HEIGHT, 0]);
    return moved(moved(body, [0, EYE_HEIGHT, 0]), [0, 0.3, k.camDistance]);
  }

  private setProp({ prop, radius, instances }: PropDraw): void {
    const { models, colours, material } = prop;
    const placed = models.flatMap((model, i) =>
      this.inSight
        .placesOf(model, radius)
        .filter(({ frame }) => inRange(prop, frame))
        .map((p) => ({ ...p, colour: colours[i] })),
    );
    const need = FLOATS_PER_INSTANCE * placed.length;
    if (this.data.length < need) this.data = new Float32Array(Math.ceil(1.5 * need));
    placed.forEach(({ frame, brightness, colour: [r, g, b] }, i) => {
      const at = i * FLOATS_PER_INSTANCE;
      this.data.set(frame, at);
      this.data.set([r * brightness, g * brightness, b * brightness, material], at + 16);
    });
    instances.write(this.data, placed.length);
  }

  private buildFor(stage: Stage, world: WorldSetup): Built {
    if (this.built?.world === world) return this.built;
    this.discard(stage);
    const { renderer, meadow } = stage;
    const { space } = world.surface;
    const ground = world.terrain?.mesh();
    meadow.setMesh(ground);
    if (world.terrain) meadow.setLook(world.terrain, world.shadows);
    this.built = {
      world,
      props: world.props.map((prop) => ({
        prop,
        radius: meshRadius(prop.mesh, space),
        mesh: renderer.createMesh(prop.mesh),
        instances: renderer.createInstances(Math.max(1, prop.models.length)),
      })),
      figures: new SimpleFigures(renderer, space, world.unit, true),
      groundRadius: ground ? meshRadius(ground, space) : 0,
    };
    return this.built;
  }

  private discard({ renderer }: Stage): void {
    if (!this.built) return;
    this.built.figures.dispose();
    for (const { mesh, instances } of this.built.props) {
      renderer.destroyMesh(mesh);
      instances.destroy();
    }
    this.built = undefined;
  }
}
