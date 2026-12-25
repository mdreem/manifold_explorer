import { Materials } from "../render/curved/materials";
import { mipChain } from "../render/curved/skinned";
import { type Bands, MATERIAL_BANDS } from "../relativity/spectrum";
import type { Gpu } from "../shell/case";
import { LAYERS } from "./layers";

/** A file with a column of square pictures, one per layer of a texture array. */
export interface MaterialsFile {
  /** Below the site's root. */
  readonly path: string;
  readonly layers: number;
  /** Brightness of each layer beyond the visible (see src/relativity/spectrum.ts). */
  readonly bands: readonly Bands[];
}

/** The pictures of trees, houses and ground. */
const SCENERY: MaterialsFile = {
  path: "scenery/materials.webp",
  layers: LAYERS.length,
  bands: LAYERS.map((name) =>
    /Leaves$|tuft|grass/.test(name)
      ? MATERIAL_BANDS.leaves
      : /Bark$|timber/.test(name)
        ? MATERIAL_BANDS.bark
        : MATERIAL_BANDS.neutral,
  ),
};

/** Fetches a file of pictures and puts them on the GPU. */
async function load(
  gpu: Gpu,
  { path, layers, bands }: MaterialsFile,
  cancelled: () => boolean,
): Promise<Materials | undefined> {
  const url = import.meta.env.BASE_URL + path;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  const file = await response.blob();
  const whole = await createImageBitmap(file, { premultiplyAlpha: "none" });
  const size = whole.width;
  if (whole.height !== size * layers) throw new Error(`${url} does not have ${layers} layers`);
  const mips = await Promise.all(
    Array.from({ length: layers }, async (_, i) =>
      mipChain(
        await createImageBitmap(whole, 0, i * size, size, size, { premultiplyAlpha: "none" }),
        Math.log2(size) - 1,
      ),
    ),
  );
  whole.close();
  const materials = cancelled() ? undefined : new Materials(gpu, mips, bands);
  for (const m of mips.flat()) m.close();
  return materials;
}

/** One world's materials, loaded in the background; undefined if the world closes before. */
export class MaterialsLoader {
  readonly ready: Promise<Materials | undefined>;
  private materials?: Materials;
  private disposed = false;

  constructor(gpu: Gpu, file = SCENERY) {
    this.ready = load(gpu, file, () => this.disposed).then((m) => (this.materials = m));
    this.ready.catch((e: unknown) => console.error("Could not load the materials", e));
  }

  dispose(): void {
    this.disposed = true;
    this.materials?.dispose();
  }
}
