import { FLOATS_PER_INSTANCE } from "../render/curved/instances";
import { type Mat4, column } from "../math/mat4";
import type { Space } from "../math/space";
import { GroundPipeline, type LookedMesh, TUFT_RANGE, lookBuffer } from "../render/curved/ground";
import type { MeshData } from "../render/curved/mesh-data";
import {
  type CurvedRenderer,
  type DrawItem,
  type GpuMesh,
  type InstanceSet,
  type PassDrawer,
} from "../render/curved/renderer";
import { layer } from "../scenery/layers";
import type { MaterialsLoader } from "../scenery/materials";
import type { Gpu, KnobDef } from "../shell/case";
import { type Shadow, ShadowMap, type Terrain } from "./terrain";

export const GROUND_KNOBS: readonly KnobDef[] = [
  {
    kind: "select",
    key: "ground",
    basic: true,
    hint: "Meadow: bumpy ground with grass and bare earth. Smooth: the plain surface with a pattern that shows its geometry.",
    label: "Ground",
    options: { Meadow: "meadow", Smooth: "smooth" },
    default: "meadow",
  },
  {
    kind: "number",
    key: "bumps",
    basic: true,
    hint: "Height of the highest bumps in the meadow.",
    visible: (v) => v.ground !== "smooth",
    label: "Bumps (m)",
    min: 0,
    max: 1,
    step: 0.05,
    default: 0.4,
  },
];

/** The height of the bumps that the knobs ask for (m), or undefined for the smooth ground. */
export const bumpsOf = (k: Readonly<Record<string, unknown>>): number | undefined =>
  k.ground === "smooth" ? undefined : ((k.bumps as number | undefined) ?? 0);

/** Plain green for the meadow until its pictures are there. */
const PLAIN = [0.29, 0.37, 0.18] as const;

/** Tufts take a while to make, so they wait until the world has kept its shape this long (ms). */
const SETTLED = 200;

/** One place where the ground is drawn: camera ← ground, and its brightness. */
export interface GroundCopy {
  readonly m: Mat4;
  readonly brightness: number;
}

/** The meadow of one world on the GPU. */
export class MeadowDrawer {
  private pipeline?: GroundPipeline;
  private mesh?: GpuMesh;
  private look?: GPUBuffer;
  private tufts?: LookedMesh;
  private waiting?: { readonly since: number; readonly make: () => void };
  private readonly copies: InstanceSet;
  private readonly near: InstanceSet;
  private disposed = false;

  constructor(
    private readonly gpu: Gpu,
    private readonly renderer: CurvedRenderer,
    materials: MaterialsLoader,
  ) {
    this.copies = renderer.createInstances();
    this.near = renderer.createInstances();
    materials.ready.then(
      (m) => {
        const layers = { grass: layer("grass"), earth: layer("earth"), tuft: layer("tuft") };
        if (m && !this.disposed) this.pipeline = new GroundPipeline(gpu, renderer, m, layers);
      },
      // The loader has reported it; the meadow stays plain.
      () => {},
    );
  }

  setMesh(mesh: MeshData | undefined): void {
    this.clear();
    this.mesh = mesh && this.renderer.createMesh(mesh);
  }

  /** Sets how the present mesh looks, and what throws shadows on it. */
  setLook(terrain: Terrain, shadows: readonly Shadow[]): void {
    this.clearLook();
    const map = new ShadowMap(terrain.chart, shadows);
    this.look = lookBuffer(this.gpu, terrain.look(map));
    const make = (): void => {
      const { mesh, look } = terrain.tufts(map);
      this.tufts = { mesh: this.renderer.createMesh(mesh), look: lookBuffer(this.gpu, look) };
    };
    this.waiting = { since: performance.now(), make };
  }

  /**
   * Sets where it is drawn this frame. `radius`: how far the ground reaches from the origin of a
   * copy, and `unit`: metres per unit of the space.
   */
  set(
    copies: readonly GroundCopy[],
    { space, unit, radius }: { space: Space; unit: number; radius: number },
  ): { items: DrawItem[]; drawers: PassDrawer[] } {
    if (!this.mesh) return { items: [], drawers: [] };
    if (this.waiting && performance.now() - this.waiting.since > SETTLED) {
      this.waiting.make();
      this.waiting = undefined;
    }
    const plain = !this.pipeline || !this.look;
    const write = (to: InstanceSet, list: readonly GroundCopy[]): void => {
      const data = new Float32Array(list.length * FLOATS_PER_INSTANCE);
      list.forEach(({ m, brightness }, i) => {
        data.set(m, i * FLOATS_PER_INSTANCE);
        const colour = plain ? PLAIN : [1, 1, 1];
        data.set(
          colour.map((c) => c * brightness),
          i * FLOATS_PER_INSTANCE + 16,
        );
      });
      to.write(data);
    };
    write(this.copies, copies);
    if (!this.pipeline || !this.look)
      return { items: [{ mesh: this.mesh, instances: this.copies }], drawers: [] };
    const reach = TUFT_RANGE / unit + radius;
    write(
      this.near,
      copies.filter(({ m }) => space.distanceFromOrigin(column(m, 3)) < reach),
    );
    this.pipeline.set({
      ground: { mesh: this.mesh, look: this.look },
      tufts: this.tufts,
      copies: this.copies,
      near: this.near,
    });
    return { items: [], drawers: [this.pipeline] };
  }

  private clearLook(): void {
    this.look?.destroy();
    if (this.tufts) {
      this.renderer.destroyMesh(this.tufts.mesh);
      this.tufts.look.destroy();
    }
    this.look = undefined;
    this.tufts = undefined;
    this.waiting = undefined;
  }

  private clear(): void {
    this.clearLook();
    if (this.mesh) this.renderer.destroyMesh(this.mesh);
    this.mesh = undefined;
  }

  dispose(): void {
    this.disposed = true;
    this.clear();
    this.copies.destroy();
    this.near.destroy();
  }
}
