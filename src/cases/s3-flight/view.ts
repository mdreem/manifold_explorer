import { type Mat4, transformVec } from "../../math/mat4";
import * as S3 from "../../math/s3";
import { hexToRgb, hsv } from "../../render/colour";
import {
  FLOATS_PER_INSTANCE,
  MATERIAL_EMISSIVE,
  MATERIAL_LIT,
} from "../../render/curved/instances";
import { ship as shipMesh, sphere } from "../../render/curved/mesh-data";
import {
  CurvedRenderer,
  type DrawItem,
  type GpuMesh,
  type InstanceSet,
  type PassDrawer,
} from "../../render/curved/renderer";
import { boulderLook } from "../../scenery/look";
import { MaterialsLoader } from "../../scenery/materials";
import { SceneryLoader } from "../../scenery/scenery";
import type { CaseContext, DiagramContext, Gpu, RenderTarget } from "../../shell/case";
import type { View } from "../../shell/split-world";
import { boostOf } from "../observer-boost";
import { drawFlightDiagram } from "./diagram";
import { exportForGrRaytracer } from "./export";
import type { Scene } from "./scenes";
import type { FlightSim } from "./sim";
import { TRAIL_CAPACITY, type Trail } from "./trail";

/** The size of the ship and of a crumb (m). */
const SHIP = 0.8;
const CRUMB = 0.05;
/** The trail runs through all colours once in so many crumbs. */
const RAINBOW = 300;

/** What the view has on the graphics card for good. */
interface Stage {
  readonly renderer: CurvedRenderer;
  readonly ship: InstanceSet;
  readonly crumbs: InstanceSet;
  readonly gpu: Gpu;
}

/** The boulders and their pictures, loaded when a scene first has some. */
interface Rocks {
  readonly materials: MaterialsLoader;
  readonly scenery: SceneryLoader;
}

type SceneItem = DrawItem & { readonly simple?: boolean };

/** The meshes whose size is in metres, so that they depend on the radius of the sphere. */
interface Sized {
  readonly R: number;
  readonly ship: GpuMesh;
  readonly crumb: GpuMesh;
}

/** Draws the scene twice, directly and through the antipode, with the ship and its trail. */
export class FlightView implements View<FlightSim> {
  private stage?: Stage;
  private built?: { readonly scene: Scene; readonly items: readonly SceneItem[] };
  private rocks?: Rocks;
  private sized?: Sized;
  /** The trail whose crumbs are on the graphics card, and how many of them are. */
  private trail?: Trail;
  private written = 0;
  private readonly crumbs = new Float32Array(TRAIL_CAPACITY * FLOATS_PER_INSTANCE);
  private exported = 0;
  private aspect = 16 / 9;

  init({ gpu }: CaseContext): void {
    const renderer = new CurvedRenderer(gpu, { curvature: 1 });
    this.stage = {
      gpu,
      renderer,
      ship: renderer.createInstances(1),
      crumbs: renderer.createInstances(TRAIL_CAPACITY),
    };
  }

  private itemsOf(scene: Scene, r: CurvedRenderer): readonly SceneItem[] {
    if (this.built?.scene === scene) return this.built.items;
    this.dropScene(r);
    const items = scene.objects.map((o): SceneItem => {
      const instances = r.createInstances(o.instances.length / FLOATS_PER_INSTANCE);
      instances.write(o.instances);
      return { mesh: r.createMesh(o.mesh), instances, simple: o.simple };
    });
    this.built = { scene, items };
    return items;
  }

  /** Draws the scene's boulders; undefined if it has none or they are not ready. */
  private boulders({ k, scene }: FlightSim, view: Mat4): PassDrawer | undefined {
    if (!this.stage || !scene.boulders) return undefined;
    const { gpu, renderer } = this.stage;
    if (!this.rocks) {
      const materials = new MaterialsLoader(gpu);
      const scenery = new SceneryLoader(gpu, renderer, materials, { kinds: ["boulder"] });
      this.rocks = { materials, scenery };
    }
    const scenery = this.rocks.scenery.get();
    scenery?.set(
      { view, unit: k.R, curvature: 1, boost: boostOf(k) },
      scene.boulders.map((b, i) => ({
        frame: b.frame,
        look: boulderLook(i, b.size * k.R, b.tint),
      })),
    );
    return scenery?.drawer;
  }

  private dropScene(r: CurvedRenderer): void {
    for (const { mesh, instances } of this.built?.items ?? []) {
      r.destroyMesh(mesh);
      instances.destroy();
    }
    this.built = undefined;
  }

  private sizedFor(R: number, r: CurvedRenderer): Sized {
    if (this.sized?.R === R) return this.sized;
    if (this.sized) for (const m of [this.sized.ship, this.sized.crumb]) r.destroyMesh(m);
    return (this.sized = {
      R,
      ship: r.createMesh(shipMesh(SHIP / R)),
      crumb: r.createMesh(sphere(CRUMB / R, 5, 8)),
    });
  }

  /** Brings the crumbs dropped since the last picture to the graphics card. */
  private writeTrail(trail: Trail, to: InstanceSet): void {
    if (trail !== this.trail) {
      this.trail = trail;
      this.written = 0;
    }
    if (trail.dropped === this.written) return;
    const first = Math.max(this.written, trail.dropped - TRAIL_CAPACITY);
    for (let n = first; n < trail.dropped; n++) {
      const place = n % TRAIL_CAPACITY;
      this.crumbs.set(trail.at(place), place * FLOATS_PER_INSTANCE);
      this.crumbs.set(
        [...hsv((place / RAINBOW) % 1, 0.7, 1), MATERIAL_EMISSIVE],
        place * FLOATS_PER_INSTANCE + 16,
      );
    }
    this.written = trail.dropped;
    // Only the new ones, unless they go past the last place and on from the first.
    const [from, last] = [first % TRAIL_CAPACITY, (trail.dropped - 1) % TRAIL_CAPACITY];
    const count = Math.min(trail.dropped, TRAIL_CAPACITY);
    to.write(this.crumbs, count, from <= last ? [from, last + 1] : [0, count]);
  }

  render(sim: FlightSim, encoder: GPUCommandEncoder, target: RenderTarget): void {
    if (!this.stage) return;
    const { renderer, ship, crumbs } = this.stage;
    const { k, scene } = sim;
    this.aspect = target.width / target.height;
    const fovY = (k.fov * Math.PI) / 180;
    const view = S3.inverse(sim.camera);
    const boulders = this.boulders(sim, view);
    const draw: DrawItem[] = this.itemsOf(scene, renderer).filter((o) => !(boulders && o.simple));
    const sized = this.sizedFor(k.R, renderer);
    if (k.view === "chase") {
      const data = new Float32Array(FLOATS_PER_INSTANCE);
      data.set(sim.ship);
      data.set([0.9, 0.92, 1, MATERIAL_LIT], 16);
      ship.write(data);
      draw.push({ mesh: sized.ship, instances: ship });
    }
    if (k.trail && sim.trail.dropped > 0) {
      this.writeTrail(sim.trail, crumbs);
      draw.push({ mesh: sized.crumb, instances: crumbs });
    }
    const { lamp } = scene;
    renderer.render(
      encoder,
      target,
      {
        view,
        fovY,
        radius: k.R,
        time: sim.time,
        fogColor: hexToRgb(k.fogColor),
        fogDensity: k.fog,
        lamp: lamp && {
          position: transformVec(view, lamp),
          color: [0.5, 0.42, 0.3],
          bothWays: k.antipodal,
        },
        headlight: lamp ? 0.08 : 0.85,
        ambient: lamp ? 0.02 : 0.12,
        antipodal: k.antipodal,
        boost: boostOf(k),
      },
      draw,
      undefined,
      boulders ? [boulders] : [],
    );
    if (sim.exports !== this.exported) {
      this.exported = sim.exports;
      const { width, height } = target;
      exportForGrRaytracer(scene, view, { fovY, width, height, radius: k.R });
    }
  }

  diagram(sim: FlightSim, d: DiagramContext): void {
    const fovY = (sim.k.fov * Math.PI) / 180;
    drawFlightDiagram(d, sim.scene, S3.inverse(sim.camera), fovY, this.aspect, sim.time);
  }

  dispose(): void {
    if (!this.stage) return;
    const { renderer, ship, crumbs } = this.stage;
    this.dropScene(renderer);
    this.rocks?.scenery.dispose();
    this.rocks?.materials.dispose();
    ship.destroy();
    crumbs.destroy();
    renderer.dispose();
  }
}
