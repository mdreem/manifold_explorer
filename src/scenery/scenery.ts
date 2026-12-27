import type { Materials } from "../render/curved/materials";
import type { CurvedRenderer, PassDrawer } from "../render/curved/renderer";
import type { Viewpoint } from "../render/curved/skinned";
import {
  type Detail,
  type TexturedMesh,
  TexturedPipeline,
  type Thing,
} from "../render/curved/textured";
import type { ShadowPart } from "../render/curved/sun-shadows";
import type { Bounds, TexturedMeshData } from "../render/curved/textured-mesh";
import type { Gpu } from "../shell/case";
import { DEEP_FOOTING, houseMeshes } from "./house";
import { HOUSE_STYLES, type Kind, type Planted, TREES } from "./look";
import type { MaterialsLoader } from "./materials";
import { STONES, STONE_DETAIL, STONE_REACH, stoneMeshes } from "./stone";
import { TREE_DETAIL, leafShare, treeMeshes } from "./tree";

type PlantedCopy = Planted & { readonly brightness?: number };

const TREE_LIMITS = {
  limits: TREE_DETAIL.slice(1).map((d) => d.from),
  size: 8,
  keep: leafShare,
  casts: { near: 1, far: 3 },
};
const HOUSE_LIMITS = { limits: [28], size: 7, opaque: true };
const STONE_LIMITS = {
  limits: STONE_DETAIL.slice(1).map((d) => d.from),
  size: STONE_REACH,
  opaque: true,
};
/** Boulders are half as large as stones and there are hundreds, so they need less detail. */
const BOULDER_LIMITS = { ...STONE_LIMITS, limits: [3, 7.5, 16] };
/** Stones reach this far into the ground at most (m), and this far where it is seen from below. */
const STONE_BED = { most: 0.3, least: 0.06 };

/** The recipes for the meshes of a kind of thing, one per variant, and when to draw less of it. */
interface Recipe {
  readonly variants: readonly (() => TexturedMeshData[])[];
  readonly detail: Detail;
}

const recipes = (footing: number): Readonly<Record<Kind, Recipe>> => {
  const deep = Math.max(STONE_BED.least, Math.min(STONE_BED.most, footing));
  return {
    tree: { variants: TREES.map((t) => () => treeMeshes(t.species, t.seed)), detail: TREE_LIMITS },
    house: {
      variants: HOUSE_STYLES.map((s) => () => houseMeshes(s, footing)),
      detail: HOUSE_LIMITS,
    },
    stone: { variants: STONES.map((s) => () => stoneMeshes(s, { deep })), detail: STONE_LIMITS },
    boulder: { variants: STONES.map((s) => () => stoneMeshes(s)), detail: BOULDER_LIMITS },
  };
};

export interface SceneryOptions {
  /** What there is in this world; making what it lacks would be wasted. */
  readonly kinds: readonly Kind[];
  /** How far houses reach into the ground (m); little where it can be seen from below. */
  readonly footing?: number;
}

type Meshes = ReadonlyMap<Kind, readonly TexturedMesh[]>;

/** Lets the browser draw a frame between two pieces of work. */
const pause = (): Promise<void> => new Promise((done) => setTimeout(done));

/** The trees, houses and stones on the GPU. */
export class Scenery {
  private constructor(
    private readonly meshes: Meshes,
    readonly drawer: PassDrawer & { dispose(): void },
  ) {}

  static async load(
    gpu: Gpu,
    renderer: CurvedRenderer,
    materials: Materials,
    { kinds, footing = DEEP_FOOTING }: SceneryOptions,
    cancelled: () => boolean,
  ): Promise<Scenery | undefined> {
    if (cancelled()) return undefined;
    const pipeline = new TexturedPipeline(gpu, renderer, materials);
    const all = recipes(footing);
    const meshes = new Map<Kind, TexturedMesh[]>();
    for (const kind of kinds) {
      const made: TexturedMesh[] = [];
      meshes.set(kind, made);
      for (const make of all[kind].variants) {
        made.push(pipeline.createMesh(make(), all[kind].detail));
        await pause();
        if (cancelled()) {
          pipeline.dispose();
          return undefined;
        }
      }
    }
    return new Scenery(meshes, pipeline);
  }

  /** The room a thing of scale 1 takes up. */
  boundsOf(kind: Kind, variant: number): Bounds {
    const { radius, top } = this.meshes.get(kind)![variant].bounds;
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
    const things = new Map([...this.meshes].map(([kind, ms]) => [kind, ms.map((): Thing[] => [])]));
    for (const { frame, brightness, look } of planted)
      things.get(look.kind)?.[look.variant].push({
        frame,
        brightness,
        tint: look.tint,
        scale: look.scale,
      });
    for (const [kind, ms] of this.meshes) ms.forEach((m, i) => use(m, things.get(kind)![i]));
  }
}

/**
 * The scenery of one world: made in the background, so the world opens at once. The world draws
 * its simple trees, houses and stones until then.
 */
export class SceneryLoader {
  private scenery?: Scenery;
  private disposed = false;

  constructor(
    gpu: Gpu,
    renderer: CurvedRenderer,
    materials: MaterialsLoader,
    options: SceneryOptions,
  ) {
    materials.ready.then(
      async (m) => {
        const cancelled = () => this.disposed;
        if (m) this.scenery = await Scenery.load(gpu, renderer, m, options, cancelled);
      },
      // The loader has reported it.
      () => {},
    );
  }

  /** The scenery, if the knob asks for it and it is ready. */
  get(knob?: unknown): Scenery | undefined {
    return knob === "simple" ? undefined : this.scenery;
  }

  dispose(): void {
    this.disposed = true;
    this.scenery?.drawer.dispose();
  }
}
