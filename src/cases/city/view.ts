import { FLOATS_PER_INSTANCE } from "../../render/curved/instances";
import { MATERIAL_BLACK_BODY, MATERIAL_SPECTRAL_LINE } from "../../render/curved/instances";
import { CLOCK_KELVIN, CLOCK_POWER } from "../../city/clock";
import { CityDrawer } from "../../city/drawer";
import { SIGNAL } from "../../city/furniture";
import { CITY_BANDS, CITY_LAYERS } from "../../city/layers";
import { type Car } from "../../city/traffic";
import { identity } from "../../math/mat4";
import { type People, PeopleLoader } from "../../people/people";
import { SkyDrawer } from "../../render/curved/spectral-sky";
import type { V3 } from "../../relativity/worldline";
import { FLOATS_PER_VERTEX, type MeshData, sphere } from "../../render/curved/mesh-data";
import { CurvedRenderer, type GpuMesh, type InstanceSet } from "../../render/curved/renderer";
import { MaterialsLoader } from "../../scenery/materials";
import { type Scenery, SceneryLoader } from "../../scenery/scenery";
import type { CaseContext, DiagramContext, RenderTarget } from "../../shell/case";
import type { View } from "../../shell/split-world";
import { Cells } from "./cells";
import { drawCityMap } from "./diagram";
import { exposureOf } from "./exposure";
import {
  type Bulb,
  type CityCamera,
  type CityScene,
  type LitBar,
  type WaitingTwin,
  cameraOf,
  sceneOf,
  standingOn,
} from "./scene";
import { drawTrip } from "./twins-diagram";
import { type CitySim, alongAxes } from "./sim";

/** Sunlight comes from here: city axes (east, up, south). */
const SUN: V3 = unit([0.24, 0.78, 0.57]);
/** The sky at the horizon. */
const HAZE = [0.78, 0.84, 0.9] as const;
const MOST_BULBS = 4096;
const MOST_BARS = 2048;
/** How bright the street is shown where it is too dark to be seen, against daylight at rest. */
const IN_THE_DARK = 0.15;

/** You are not in the picture. The figure that is you in other worlds is the twin at home here. */
const standing = (twin?: WaitingTwin) => ({
  places: twin ? [{ frame: twin.frame }] : [],
  motion: { distance: 0, walk: 0, time: twin?.time ?? 0 },
});

/** A square with sides of 1 that faces +z, in flat space. */
const flatSquare = (): MeshData => ({
  vertices: new Float32Array(
    [
      [-0.5, -0.5],
      [0.5, -0.5],
      [0.5, 0.5],
      [-0.5, 0.5],
    ].flatMap(([x, y]) => [x, y, 0, 1, 0, 0, 1, 0, 0, 0]),
  ),
  indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
});

function unit(v: V3): V3 {
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
}

/** A ball in flat space, made from one on the 3-sphere so small that it is flat. */
function flatBall(radius: number): MeshData {
  const { vertices, indices } = sphere(1e-3, 8, 12);
  const flat = vertices.slice();
  for (let i = 0; i < flat.length; i += FLOATS_PER_VERTEX) {
    for (let c = 0; c < 3; c++) flat[i + c] *= radius / 1e-3;
    flat[i + 3] = 1;
    flat[i + 7] = 0;
  }
  return { vertices: flat, indices };
}

/** What the view has on the graphics card. */
interface Stage {
  readonly renderer: CurvedRenderer;
  readonly materials: MaterialsLoader;
  readonly pictures: MaterialsLoader;
  readonly scenery: SceneryLoader;
  readonly city: CityDrawer;
  readonly people: PeopleLoader;
  readonly sky: SkyDrawer;
  readonly bulb: GpuMesh;
  readonly bulbs: InstanceSet;
  readonly bar: GpuMesh;
  readonly bars: InstanceSet;
}

/** Draws the city: hands what scene.ts finds to the graphics card. */
export class CityView implements View<CitySim> {
  private stage?: Stage;
  private readonly cells = new Cells();
  private readonly bulbData = new Float32Array(FLOATS_PER_INSTANCE * MOST_BULBS);
  private readonly barData = new Float32Array(FLOATS_PER_INSTANCE * MOST_BARS);
  private readonly reached: string[] = [];
  /** From the last picture, for the map. */
  private cars: readonly Car[] = [];
  private aspect = 1.6;

  init({ gpu }: CaseContext): void {
    const renderer = new CurvedRenderer(gpu, { spectral: true, curvature: 0, sun: SUN });
    const materials = new MaterialsLoader(gpu);
    const pictures = new MaterialsLoader(gpu, {
      path: "city/materials.webp",
      layers: CITY_LAYERS.length,
      bands: CITY_BANDS,
    });
    this.stage = {
      renderer,
      materials,
      pictures,
      scenery: new SceneryLoader(gpu, renderer, materials, { kinds: ["tree"] }),
      city: new CityDrawer(gpu, renderer, pictures),
      people: new PeopleLoader(gpu, renderer),
      sky: new SkyDrawer(gpu, renderer),
      bulb: renderer.createMesh(flatBall(SIGNAL.radius)),
      bulbs: renderer.createInstances(64),
      bar: renderer.createMesh(flatSquare()),
      bars: renderer.createInstances(64),
    };
  }

  render(sim: CitySim, encoder: GPUCommandEncoder, target: RenderTarget): void {
    if (!this.stage) return;
    const { renderer, city, sky, bulb, bulbs, bar, bars } = this.stage;
    const { k } = sim;
    this.aspect = target.width / target.height;
    const scenery = this.stage.scenery.get("realistic");
    const people = this.stage.people.get("realistic");
    const camera = cameraOf(sim, this.aspect);
    const scene = sceneOf(sim, this.cells, camera, {
      thing: (kind) => city.bounds(kind),
      tree: (variant) => scenery?.boundsOf("tree", variant),
    });
    this.cars = scene.cars;
    if (scene.redLooksGreen) this.reached.push("green");

    const from = { view: identity(), unit: 1, curvature: 0, boost: camera.bent } as const;
    this.setBulbs(bulbs, scene.bulbs);
    this.setBars(bars, scene.figures);
    city.set(scene.things, from);
    scenery?.set(from, scene.trees);
    people?.set(from, standing(scene.twin), scene.walkers);
    const sun = alongAxes(camera.axes, SUN);
    sky.set(alongAxes(camera.axes, [0, 1, 0]), sun);
    if (k.shadows) this.castShadows(this.stage, encoder, camera, scene, scenery, people);
    else renderer.shadows!.hide();

    renderer.render(
      encoder,
      target,
      {
        view: identity(),
        fovY: camera.fovY,
        radius: 1,
        time: 0,
        fogColor: HAZE,
        fogDensity: 0.0012,
        endDistance: k.reach,
        lamp: { position: [...sun, 0], color: [0.62, 0.6, 0.55], atInfinity: true },
        headlight: 0.12,
        ambient: 0.42,
        figureFill: 0.12,
        antipodal: false,
        curvature: 0,
        maxDistance: 1.5 * k.reach,
        boost: { ...camera.boost, doppler: k.doppler },
        light: {
          beaming: k.beaming,
          inTheDark: sim.twins && k.dark ? IN_THE_DARK : 0,
          exposure: exposureOf(k, camera.boost, camera.fovY, this.aspect),
          effects: camera.effects,
        },
      },
      [
        { mesh: bulb, instances: bulbs },
        { mesh: bar, instances: bars },
      ],
      undefined,
      // The houses first, which hide most of the rest, and the sky where nothing else is.
      [
        ...city.drawers,
        ...(scenery ? [scenery.drawer] : []),
        ...(people ? this.stage.people.drawers : []),
        sky,
      ],
    );
  }

  /** Draws the shadow maps: what moves every time, what stands still only where it is needed. */
  private castShadows(
    { renderer, city, people: { drawers } }: Stage,
    encoder: GPUCommandEncoder,
    { axes, eye, effects }: CityCamera,
    { casters, twin }: CityScene,
    scenery?: Scenery,
    people?: People,
  ): void {
    const inCamera = (v: V3): V3 => alongAxes(axes, v);
    const view = {
      axes: [inCamera([1, 0, 0]), inCamera([0, 1, 0]), inCamera([0, 0, 1])],
      eye,
      laws: effects,
    } as const;
    const shadows = renderer.shadows!;
    const solid = [...city.drawers, ...(scenery ? [scenery.drawer] : [])];
    for (const due of shadows.due(view, `${city.ready} ${scenery !== undefined}`)) {
      const { things, trees } = standingOn(due, this.cells);
      city.cast(due.part, things);
      scenery?.cast(due.part, trees);
      shadows.draw(encoder, due.part, solid);
    }
    shadows.look(view);
    city.cast("moving", casters.cars);
    people?.cast(casters.people, standing(twin));
    shadows.draw(encoder, "moving", [...city.drawers, ...(people ? drawers : [])]);
  }

  private setBulbs(instances: InstanceSet, bulbs: readonly Bulb[]): void {
    const n = Math.min(bulbs.length, MOST_BULBS);
    for (let i = 0; i < n; i++) {
      const { frame, nm, power } = bulbs[i];
      this.bulbData.set(frame, i * FLOATS_PER_INSTANCE);
      this.bulbData.set([nm, power, 0, MATERIAL_SPECTRAL_LINE], i * FLOATS_PER_INSTANCE + 16);
    }
    instances.write(this.bulbData, n);
  }

  private setBars(instances: InstanceSet, bars: readonly LitBar[]): void {
    const n = Math.min(bars.length, MOST_BARS);
    for (let i = 0; i < n; i++) {
      const { frame, kelvin } = bars[i];
      this.barData.set(frame, i * FLOATS_PER_INSTANCE);
      this.barData.set(
        [kelvin, CLOCK_POWER, CLOCK_KELVIN, MATERIAL_BLACK_BODY],
        i * FLOATS_PER_INSTANCE + 16,
      );
    }
    instances.write(this.barData, n);
  }

  achieved(): string[] {
    return this.reached.splice(0);
  }

  diagram(sim: CitySim, d: DiagramContext): void {
    if (sim.twins) return drawTrip(d, sim.twins, sim.k.tripMap);
    const { eye, axes, bent, fovY } = cameraOf(sim, d.aspect);
    const [x, y, z] = bent.u;
    drawCityMap(d, {
      eye,
      axes,
      fovX: 2 * Math.atan(Math.tan(fovY / 2) * d.aspect),
      velocity: [x / bent.gamma, y / bent.gamma, z / bent.gamma],
      cars: this.cars,
    });
  }

  dispose(): void {
    if (!this.stage) return;
    const { people, scenery, city, sky, materials, pictures, bulbs, bars, renderer } = this.stage;
    for (const x of [people, scenery, city, sky, materials, pictures]) x.dispose();
    bulbs.destroy();
    bars.destroy();
    renderer.dispose();
    this.stage = undefined;
  }
}
