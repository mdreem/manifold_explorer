import type { Materials } from "../render/curved/materials";
import type { CurvedRenderer, PassDrawer } from "../render/curved/renderer";
import type { Viewpoint } from "../render/curved/skinned";
import type { Bounds, TexturedMeshData } from "../render/curved/textured-mesh";
import {
  type Detail,
  type TexturedMesh,
  TexturedPipeline,
  type Thing,
} from "../render/curved/textured";
import type { ShadowPart } from "../render/curved/sun-shadows";
import type { Gpu } from "../shell/case";
import type { MaterialsLoader } from "../scenery/materials";
import { CORNERS, ROWS, buildingMeshes, towerMeshes } from "./building";
import { homeClockMeshes, roofClockMeshes, streetClockMeshes } from "./clock";
import { benchMeshes, binMeshes, fountainMeshes, lampMeshes, signalMeshes } from "./furniture";
import { type BlockKind, markingMeshes, tileMeshes } from "./street";
import { VEHICLES, vehicleMeshes } from "./vehicle";

const BUILDINGS = [...ROWS, ...CORNERS];
const VEHICLE_STYLES = Object.values(VEHICLES);

/** How every kind of thing is made, with the distances (m) at which it gets simpler. */
const KINDS = {
  ...Object.fromEntries(
    (["houses", "park", "tower"] satisfies BlockKind[]).map((k) => [
      `tile-${k}`,
      { make: () => tileMeshes(k), limits: [75, 160], size: 46 },
    ]),
  ),
  markings: { make: markingMeshes, limits: [75], size: 46 },
  ...Object.fromEntries(
    BUILDINGS.map((s, i) => [
      `building-${i}`,
      { make: () => buildingMeshes(s), limits: [70], size: 24 },
    ]),
  ),
  office: { make: towerMeshes, limits: [130], size: 60 },
  ...Object.fromEntries(
    VEHICLE_STYLES.map((v, i) => [
      `vehicle-${i}`,
      { make: () => vehicleMeshes(v), limits: [40], size: 6 },
    ]),
  ),
  lamp: { make: lampMeshes, limits: [35], size: 7 },
  signal: { make: signalMeshes, limits: [35], size: 4 },
  bench: { make: benchMeshes, limits: [25], size: 2 },
  bin: { make: binMeshes, limits: [25], size: 2 },
  fountain: { make: fountainMeshes, limits: [60], size: 9 },
  "clock-home": { make: homeClockMeshes, limits: [40], size: 6 },
  "clock-street": { make: streetClockMeshes, limits: [30], size: 4 },
  "clock-roof": { make: roofClockMeshes, limits: [30], size: 3 },
} as Readonly<Record<string, Detail & { make(): TexturedMeshData[] }>>;

/** The things to draw this frame, by kind. */
export type CityThings = Map<string, Thing[]>;

/** Everything of the city that has pictures on it, on the GPU. */
export class CityDrawer {
  private pipeline?: TexturedPipeline;
  private readonly meshes = new Map<string, TexturedMesh>();
  private disposed = false;

  constructor(gpu: Gpu, renderer: CurvedRenderer, materials: MaterialsLoader) {
    materials.ready.then(
      (m) => (m ? this.build(gpu, renderer, m) : undefined),
      // The loader has reported it.
      () => {},
    );
  }

  /** Makes one kind after the other, with room for a frame in between. */
  private async build(gpu: Gpu, renderer: CurvedRenderer, materials: Materials): Promise<void> {
    if (this.disposed) return;
    const pipeline = new TexturedPipeline(gpu, renderer, materials);
    this.pipeline = pipeline;
    for (const [name, kind] of Object.entries(KINDS)) {
      this.meshes.set(name, pipeline.createMesh(kind.make(), { ...kind, opaque: true }));
      await new Promise((done) => setTimeout(done));
      if (this.disposed) {
        pipeline.dispose();
        return;
      }
    }
  }

  set(things: CityThings, from: Viewpoint): void {
    for (const [name, mesh] of this.meshes) mesh.setThings(things.get(name) ?? [], from);
  }

  /** Sets what casts shadows onto a part of the shadow map. */
  cast(part: ShadowPart, things: CityThings): void {
    for (const [name, mesh] of this.meshes) mesh.setCasters(part, things.get(name) ?? []);
  }

  /** How many kinds of things are made by now. */
  get ready(): number {
    return this.meshes.size;
  }

  /** The room a kind of thing takes up, once it is made. */
  bounds(kind: string): Bounds | undefined {
    return this.meshes.get(kind)?.bounds;
  }

  get drawers(): readonly PassDrawer[] {
    return this.pipeline ? [this.pipeline] : [];
  }

  dispose(): void {
    this.disposed = true;
    this.pipeline?.dispose();
  }
}
