import type { Materials } from "../render/curved/materials";
import type { CurvedRenderer, PassDrawer } from "../render/curved/renderer";
import type { Viewpoint } from "../render/curved/skinned";
import { type TexturedMesh, TexturedPipeline, type Thing } from "../render/curved/textured";
import type { ShadowPart } from "../render/curved/sun-shadows";
import type { Bounds } from "../render/curved/textured-mesh";
import type { Gpu } from "../shell/case";
import { DEEP_FOOTING, houseMeshes } from "./house";
import { HOUSE_STYLES, type Look, type Planted, TREES } from "./look";
import type { MaterialsLoader } from "./materials";
import { TREE_DETAIL, leafShare, treeMeshes } from "./tree";

type PlantedCopy = Planted & { readonly brightness?: number };

const TREE_LIMITS = {
  limits: TREE_DETAIL.slice(1).map((d) => d.from),
  size: 8,
  keep: leafShare,
  casts: { near: 1, far: 3 },
};
const HOUSE_LIMITS = { limits: [28], size: 7, opaque: true };

/** Lets the browser draw a frame between two pieces of work. */
const pause = (): Promise<void> => new Promise((done) => setTimeout(done));

/** The trees and houses on the GPU. */
export class Scenery {
  private constructor(
    private readonly meshes: Readonly<Record<Look["kind"], readonly TexturedMesh[]>>,
    readonly drawer: PassDrawer & { dispose(): void },
  ) {}

  static async load(
    gpu: Gpu,
    renderer: CurvedRenderer,
    materials: Materials,
    footing: number,
    cancelled: () => boolean,
  ): Promise<Scenery | undefined> {
    if (cancelled()) return undefined;
    const pipeline = new TexturedPipeline(gpu, renderer, materials);
    const tree: TexturedMesh[] = [];
    const house: TexturedMesh[] = [];
    const build = [
      ...TREES.map((t) => () => {
        tree.push(pipeline.createMesh(treeMeshes(t.species, t.seed), TREE_LIMITS));
      }),
      ...HOUSE_STYLES.map((s) => () => {
        house.push(pipeline.createMesh(houseMeshes(s, footing), HOUSE_LIMITS));
      }),
    ];
    for (const b of build) {
      b();
      await pause();
      if (cancelled()) {
        pipeline.dispose();
        return undefined;
      }
    }
    return new Scenery({ tree, house }, pipeline);
  }

  /** The room a tree or house of scale 1 takes up. */
  boundsOf(kind: Look["kind"], variant: number): Bounds {
    const { radius, top } = this.meshes[kind][variant].bounds;
    // Far off, a tree has fewer leaf cards, which are larger.
    const grown = kind === "tree" ? 2 : 0;
    return { radius: radius + grown, top: top + grown };
  }

  /** Sets what is drawn this frame, as seen `from` the camera. */
  set(from: Viewpoint, planted: Iterable<PlantedCopy>): void {
    this.sort(planted, (m, things) => m.setThings(things, from));
  }

  /** Sets what casts shadows onto a part of the shadow map. */
  cast(part: ShadowPart, planted: Iterable<PlantedCopy>): void {
    this.sort(planted, (m, things) => m.setCasters(part, things));
  }

  private sort(
    planted: Iterable<PlantedCopy>,
    use: (m: TexturedMesh, things: readonly Thing[]) => void,
  ): void {
    const things = {
      tree: this.meshes.tree.map((): Thing[] => []),
      house: this.meshes.house.map((): Thing[] => []),
    };
    for (const { frame, brightness, look } of planted)
      things[look.kind][look.variant].push({
        frame,
        brightness,
        tint: look.tint,
        scale: look.scale,
      });
    for (const kind of ["tree", "house"] as const)
      this.meshes[kind].forEach((m, i) => use(m, things[kind][i]));
  }
}

/**
 * The scenery of one world: made in the background, so the world opens at once. The world draws
 * its simple trees and houses until then.
 */
export class SceneryLoader {
  private scenery?: Scenery;
  private disposed = false;

  /** `footing`: how far houses reach into the ground (m); little where it can be seen from below. */
  constructor(
    gpu: Gpu,
    renderer: CurvedRenderer,
    materials: MaterialsLoader,
    footing = DEEP_FOOTING,
  ) {
    materials.ready.then(
      async (m) => {
        const cancelled = () => this.disposed;
        if (m) this.scenery = await Scenery.load(gpu, renderer, m, footing, cancelled);
      },
      // The loader has reported it.
      () => {},
    );
  }

  /** The scenery, if the knob asks for it and it is ready. */
  get(knob: unknown): Scenery | undefined {
    return knob === "simple" ? undefined : this.scenery;
  }

  dispose(): void {
    this.disposed = true;
    this.scenery?.drawer.dispose();
  }
}
