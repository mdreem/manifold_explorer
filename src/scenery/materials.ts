import { Materials } from "../render/curved/materials";
import { mipChain } from "../render/curved/skinned";
import type { Gpu } from "../shell/case";
import { LAYERS } from "./layers";

const FILE = `${import.meta.env.BASE_URL}scenery/materials.webp`;

/** Fetches the pictures of trees, houses and ground, and puts them on the GPU. */
async function load(gpu: Gpu, cancelled: () => boolean): Promise<Materials | undefined> {
  const response = await fetch(FILE);
  if (!response.ok) throw new Error(`${FILE}: HTTP ${response.status}`);
  const file = await response.blob();
  const whole = await createImageBitmap(file, { premultiplyAlpha: "none" });
  const size = whole.width;
  if (whole.height !== size * LAYERS.length) throw new Error(`${FILE} does not match LAYERS`);
  const mips = await Promise.all(
    LAYERS.map(async (_, i) =>
      mipChain(
        await createImageBitmap(whole, 0, i * size, size, size, { premultiplyAlpha: "none" }),
        Math.log2(size) - 1,
      ),
    ),
  );
  whole.close();
  const materials = cancelled() ? undefined : new Materials(gpu, mips);
  for (const m of mips.flat()) m.close();
  return materials;
}

/** One world's materials, loaded in the background; undefined if the world closes before. */
export class MaterialsLoader {
  readonly ready: Promise<Materials | undefined>;
  private materials?: Materials;
  private disposed = false;

  constructor(gpu: Gpu) {
    this.ready = load(gpu, () => this.disposed).then((m) => (this.materials = m));
    this.ready.catch((e: unknown) => console.error("Could not load the materials", e));
  }

  dispose(): void {
    this.disposed = true;
    this.materials?.dispose();
  }
}
