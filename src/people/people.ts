import type { Mat4 } from "../math/mat4";
import {
  FLOATS_PER_BONE,
  type Figure,
  SKINNED_VERTEX_BYTES,
  type SkinnedData,
  type SkinnedMesh,
  type SkinnedPipeline,
  mipChain,
} from "../render/curved/skinned";

/** Realistic people from Microsoft Rocketbox, converted by scripts/people/build_people.py. */
export interface PersonInfo {
  readonly id: string;
  readonly vertices: number;
  readonly indices: number;
  readonly bones: number;
  /** Frames in the looping walk clip. */
  readonly frames: number;
  /** Metres walked in one loop of the clip. */
  readonly stride: number;
}

const FOLDER = `${import.meta.env.BASE_URL}people/`;

/** Splits a person's .bin file into its vertices, indices and skinning matrices. */
export function parsePerson(
  info: PersonInfo,
  file: ArrayBuffer,
): Omit<SkinnedData, "atlas" | "bones" | "frames"> {
  const vertexBytes = info.vertices * SKINNED_VERTEX_BYTES;
  // Indices are padded to whole 32-bit words.
  const paletteStart = vertexBytes + Math.ceil(info.indices / 2) * 4;
  const paletteLength = info.frames * info.bones * FLOATS_PER_BONE;
  if (file.byteLength !== paletteStart + paletteLength * 4)
    throw new Error(`${info.id}.bin does not match people.json`);
  return {
    vertices: new Uint8Array(file, 0, vertexBytes),
    indices: new Uint16Array(file, vertexBytes, info.indices),
    palette: new Float32Array(file, paletteStart, paletteLength),
  };
}

/**
 * Where in the clip (in frames) someone is who has walked `distance` metres. Driving the clip
 * by distance rather than time keeps the feet planted at every walking speed.
 */
export function clipTime(info: PersonInfo, distance: number): number {
  const cycles = distance / info.stride;
  // The outer % guards against rounding up to exactly `frames`.
  return ((cycles - Math.floor(cycles)) * info.frames) % info.frames;
}

export interface WalkingPerson {
  readonly frame: Mat4;
  /** Metres walked so far. */
  readonly distance: number;
}

/** The people on the GPU. Person i of a crowd is always the same one of them. */
export class People {
  private constructor(
    private readonly infos: readonly PersonInfo[],
    private readonly meshes: readonly SkinnedMesh[],
  ) {}

  /** Loads everyone; `cancelled` is asked before anything is uploaded. */
  static async load(
    pipeline: SkinnedPipeline,
    cancelled: () => boolean,
  ): Promise<People | undefined> {
    const get = async (name: string): Promise<Response> => {
      const r = await fetch(FOLDER + name);
      if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
      return r;
    };
    const infos = (await (await get("people.json")).json()) as PersonInfo[];
    const loaded = await Promise.all(
      infos.map(async (info) => {
        const [file, image] = await Promise.all([
          get(`${info.id}.bin`).then((r) => r.arrayBuffer()),
          get(`${info.id}.webp`).then((r) => r.blob()),
        ]);
        const atlas = await createImageBitmap(image, { premultiplyAlpha: "none" });
        const { bones, frames } = info;
        return {
          data: { ...parsePerson(info, file), bones, frames, atlas },
          mips: await mipChain(atlas),
        };
      }),
    );
    const meshes = cancelled() ? [] : loaded.map((p) => pipeline.createMesh(p.data, p.mips));
    for (const p of loaded) for (const m of p.mips) m.close();
    return cancelled() ? undefined : new People(infos, meshes);
  }

  /** Sets who is drawn this frame. */
  setCrowd(crowd: readonly WalkingPerson[]): void {
    const figures: Figure[][] = this.infos.map(() => []);
    crowd.forEach((p, i) => {
      const kind = i % this.infos.length;
      figures[kind].push({ frame: p.frame, clipTime: clipTime(this.infos[kind], p.distance) });
    });
    this.meshes.forEach((m, kind) => m.setFigures(figures[kind]));
  }
}
