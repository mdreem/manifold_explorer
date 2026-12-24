import { mipChain } from "../render/curved/skinned";

const FOLDER = `${import.meta.env.BASE_URL}planet`;
/** Pictures in layers.webp, top to bottom (see scripts/planet/build_earth.py). */
const LAYERS = ["height", "water", "lights"] as const;

type Rgb = [number, number, number];

/** The maps of the wormhole's planet on the GPU: one plain colour until the files have loaded. */
export class PlanetMaps {
  private textures: GPUTexture[];
  private readonly sampler: GPUSampler;
  private asked = false;
  private disposed = false;

  constructor(
    private readonly device: GPUDevice,
    /** Called when the maps replace the plain ones: bind groups must be made anew. */
    private readonly onLoad: () => void,
  ) {
    this.sampler = device.createSampler({
      addressModeU: "repeat",
      magFilter: "linear",
      minFilter: "linear",
      mipmapFilter: "linear",
      maxAnisotropy: 8,
    });
    this.textures = [
      this.plain("rgba8unorm-srgb", [[40, 70, 110]]),
      this.plain("r8unorm", [[0, 0, 0]]),
      this.plain(
        "r8unorm",
        LAYERS.map((): Rgb => [0, 0, 0]),
      ),
    ];
  }

  /** Starts loading the maps, once. */
  load(): void {
    if (this.asked) return;
    this.asked = true;
    this.fetchAll().catch((e: unknown) => console.error("Could not load the planet's maps", e));
  }

  /** Bindings 3 to 6 of wgsl/planet.wgsl. */
  entries(): GPUBindGroupEntry[] {
    const [ground, clouds, layers] = this.textures;
    return [
      { binding: 3, resource: this.sampler },
      { binding: 4, resource: ground.createView() },
      { binding: 5, resource: clouds.createView() },
      { binding: 6, resource: layers.createView({ dimension: "2d-array" }) },
    ];
  }

  private async fetchAll(): Promise<void> {
    const pictures = await Promise.all([
      this.picture("ground.webp", 1),
      this.picture("clouds.webp", 1),
      this.picture("layers.webp", LAYERS.length),
    ]);
    if (!this.disposed) {
      const old = this.textures;
      const formats = ["rgba8unorm-srgb", "r8unorm", "r8unorm"] as const;
      this.textures = pictures.map((mips, i) => this.upload(formats[i], mips));
      this.onLoad();
      for (const t of old) t.destroy();
    }
    for (const m of pictures.flat(2)) m.close();
  }

  /** A file's layers, each with its mip levels. */
  private async picture(name: string, layers: number): Promise<ImageBitmap[][]> {
    const file = `${FOLDER}/${name}`;
    const response = await fetch(file);
    if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
    const whole = await createImageBitmap(await response.blob(), { premultiplyAlpha: "none" });
    const { width } = whole;
    const height = whole.height / layers;
    const chains = await Promise.all(
      Array.from({ length: layers }, async (_, i) =>
        mipChain(
          await createImageBitmap(whole, 0, i * height, width, height, {
            premultiplyAlpha: "none",
          }),
          Math.log2(height) + 1,
        ),
      ),
    );
    whole.close();
    return chains;
  }

  private create(format: GPUTextureFormat, size: number[], mipLevelCount: number): GPUTexture {
    return this.device.createTexture({
      label: "planet map",
      size,
      mipLevelCount,
      format,
      usage:
        GPUTextureUsage.TEXTURE_BINDING |
        GPUTextureUsage.COPY_DST |
        GPUTextureUsage.RENDER_ATTACHMENT,
    });
  }

  private plain(format: "rgba8unorm-srgb" | "r8unorm", layers: Rgb[]): GPUTexture {
    const texture = this.create(format, [1, 1, layers.length], 1);
    layers.forEach((c, z) =>
      this.device.queue.writeTexture(
        { texture, origin: [0, 0, z] },
        new Uint8Array(format === "r8unorm" ? [c[0]] : [...c, 255]),
        {},
        [1, 1],
      ),
    );
    return texture;
  }

  private upload(format: GPUTextureFormat, layers: ImageBitmap[][]): GPUTexture {
    const [{ width, height }] = layers[0];
    const texture = this.create(format, [width, height, layers.length], layers[0].length);
    layers.forEach((chain, z) =>
      chain.forEach((source, mipLevel) =>
        this.device.queue.copyExternalImageToTexture(
          { source },
          { texture, mipLevel, origin: [0, 0, z] },
          [source.width, source.height],
        ),
      ),
    );
    return texture;
  }

  dispose(): void {
    this.disposed = true;
    for (const t of this.textures) t.destroy();
  }
}
