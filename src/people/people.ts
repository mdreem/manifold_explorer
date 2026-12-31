import type { CurvedRenderer, PassDrawer } from "../render/curved/renderer";
import type { Gpu } from "../shell/case";
import { type Lease, share } from "../shell/shared";
import {
  type ClipPose,
  FLOATS_PER_BONE,
  type Figure,
  type LevelOfDetail,
  SKINNED_VERTEX_BYTES,
  type SkinnedData,
  SkinnedFigure,
  type SkinnedMesh,
  SkinnedPipeline,
  type Viewpoint,
  boneMatrix,
  mipChain,
  withCoarser,
} from "../render/curved/skinned";

/** Realistic people from Microsoft Rocketbox, converted by scripts/people/build_people.py. */
export interface PersonInfo {
  readonly id: string;
  readonly lods: readonly LevelOfDetail[];
  readonly bones: number;
  /** Frames in the looping walk clip. */
  readonly frames: number;
  /** Metres walked in one loop of the clip. */
  readonly stride: number;
  /** Only the player's avatar, who also stands still and carries the first-person camera. */
  readonly player?: {
    readonly idleFrames: number;
    readonly headBone: number;
    /** The camera's place in the rest pose: metres right, up and back from the feet. */
    readonly eye: readonly [number, number, number];
  };
}

/** Frames per second of the standing clip (every other frame of a 30 fps recording). */
const IDLE_FPS = 15;

/** Cell (m) of the level of detail made here for crowds in the distance: some two pixels there. */
const FAR_CELL = 0.2;

const FOLDER = `${import.meta.env.BASE_URL}people/`;

/** Splits a person's .bin file into its vertices, indices and skinning matrices. */
export function parsePerson(info: PersonInfo, file: ArrayBuffer): Omit<SkinnedData, "atlas"> {
  const total = (key: keyof LevelOfDetail): number => info.lods.reduce((n, l) => n + l[key], 0);
  const vertexBytes = total("vertices") * SKINNED_VERTEX_BYTES;
  // Padded to an even number, because GPU buffers are written in whole 32-bit words.
  const indices = Math.ceil(total("indices") / 2) * 2;
  const paletteStart = vertexBytes + indices * 2;
  const idleFrames = info.player?.idleFrames ?? 0;
  const paletteLength = (info.frames + idleFrames) * info.bones * FLOATS_PER_BONE;
  if (file.byteLength !== paletteStart + paletteLength * 4)
    throw new Error(`${info.id}.bin does not match people.json`);
  return {
    lods: info.lods,
    bones: info.bones,
    walkFrames: info.frames,
    idleFrames,
    vertices: new Uint8Array(file, 0, vertexBytes),
    indices: new Uint16Array(file, vertexBytes, indices),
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

/**
 * The place in the clip of someone who has walked `distance` metres, and its pace if they walk at
 * `velocity` (units of c). For the feet to stay planted, the street has to pass by at walking speed
 * for the walker too, and to them it is shortened by γ.
 */
export function gait(
  info: PersonInfo,
  distance: number,
  velocity: readonly [number, number, number] = [0, 0, 0],
): { walkTime: number; idleTime: number; pace: number } {
  const beta = Math.hypot(...velocity);
  return {
    walkTime: clipTime(info, distance * Math.sqrt(1 - beta * beta)),
    idleTime: 0,
    pace: (beta * info.frames) / info.stride,
  };
}

/** Where someone is seen: once, or once per copy of a closed space. */
export type Place = Pick<Figure, "frame" | "brightness" | "velocity">;

export interface WalkingPerson {
  /** Which of the crowd's people this is; by default its place in the list. */
  readonly who?: number;
  readonly places: readonly Place[];
  /** Metres walked so far. */
  readonly distance: number;
}

/** What the player's avatar is doing. */
export interface PlayerMotion {
  /** Metres walked so far. */
  readonly distance: number;
  /** 0 standing … 1 walking. */
  readonly walk: number;
  /** Seconds, for the breathing while standing. */
  readonly time: number;
}

/** The player's place in the clips. */
export function playerPose(info: PersonInfo, m: PlayerMotion): ClipPose {
  const idleFrames = info.player?.idleFrames ?? 1;
  return {
    walkTime: clipTime(info, m.distance),
    idleTime: (m.time * IDLE_FPS) % idleFrames,
    walk: m.walk,
  };
}

/** Where the first-person camera is: metres right, up and back from the feet. */
export function eyePosition(
  info: PersonInfo,
  data: Omit<SkinnedData, "atlas">,
  m: PlayerMotion,
): [number, number, number] {
  if (!info.player) throw new Error(`${info.id} is not the player's avatar`);
  const [x, y, z] = info.player.eye;
  const b = boneMatrix(data, info.player.headBone, playerPose(info, m));
  const row = (r: number): number => b[r] * x + b[r + 1] * y + b[r + 2] * z + b[r + 3];
  return [row(0), row(4), row(8)];
}

/** A person as they are in every world. */
interface Person {
  readonly info: PersonInfo;
  readonly data: Omit<SkinnedData, "atlas">;
  readonly figure: SkinnedFigure;
}

async function get(name: string): Promise<Response> {
  const r = await fetch(FOLDER + name);
  if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
  return r;
}

/** Who there is. */
export const fetchPersonInfos = async (): Promise<PersonInfo[]> =>
  (await (await get("people.json")).json()) as PersonInfo[];

/** One person's shape, clips and looks. Whoever asks closes the atlas. */
export async function fetchPerson(
  info: PersonInfo,
): Promise<{ info: PersonInfo; data: Omit<SkinnedData, "atlas">; atlas: ImageBitmap }> {
  const [file, image] = await Promise.all([
    get(`${info.id}.bin`).then((r) => r.arrayBuffer()),
    get(`${info.id}.webp`).then((r) => r.blob()),
  ]);
  const atlas = await createImageBitmap(image, { premultiplyAlpha: "none" });
  return { info, data: parsePerson(info, file), atlas };
}

/** Loads everyone, or no one if this is `cancelled` before they are uploaded. */
async function loadPersons(
  gpu: Gpu,
  cancelled: () => boolean,
): Promise<readonly Person[] | undefined> {
  const infos = await fetchPersonInfos();
  const loaded = await Promise.all(
    infos.map(async (i) => {
      const { info, data, atlas } = await fetchPerson(i);
      return { info, data: withCoarser(data, FAR_CELL), mips: await mipChain(atlas) };
    }),
  );
  const persons = cancelled()
    ? undefined
    : loaded.map(({ info, data, mips }) => ({
        info,
        data,
        figure: new SkinnedFigure(gpu, data, mips),
      }));
  for (const p of loaded) for (const m of p.mips) m.close();
  return persons;
}

interface Actor extends Person {
  readonly mesh: SkinnedMesh;
}

/**
 * The people of one world: the player's avatar, whom nobody in the crowd looks like, and the
 * others, of whom person i of a crowd is always the same one.
 */
export class People {
  private readonly player: Actor;
  private readonly others: readonly Actor[];

  constructor(pipeline: SkinnedPipeline, persons: readonly Person[]) {
    const actors = persons.map((p) => ({ ...p, mesh: pipeline.createMesh(p.figure) }));
    const player = actors.find((p) => p.info.player);
    if (!player) throw new Error("people.json has no avatar for the player");
    this.player = player;
    this.others = actors.filter((p) => p !== player);
  }

  /** Sets who is drawn this frame, as seen `from` the camera. */
  set(
    from: Viewpoint,
    player: { readonly places: readonly Place[]; readonly motion: PlayerMotion },
    crowd: readonly WalkingPerson[] = [],
  ): void {
    const pose = playerPose(this.player.info, player.motion);
    this.player.mesh.setFigures(
      player.places.map((p) => ({ ...p, ...pose })),
      from,
    );
    this.sort(crowd, (m, figures) => m.setFigures(figures, from));
  }

  /** Sets who casts a shadow, in the picture or not. The player's avatar does so where it is given. */
  cast(
    crowd: readonly WalkingPerson[],
    player?: { readonly places: readonly Place[]; readonly motion: PlayerMotion },
  ): void {
    if (player) {
      const pose = playerPose(this.player.info, player.motion);
      this.player.mesh.setCasters(player.places.map((p) => ({ ...p, ...pose })));
    }
    this.sort(crowd, (m, figures) => m.setCasters(figures));
  }

  private sort(
    crowd: readonly WalkingPerson[],
    use: (m: SkinnedMesh, figures: readonly Figure[]) => void,
  ): void {
    const figures: Figure[][] = this.others.map(() => []);
    crowd.forEach((p, i) => {
      const kind = (p.who ?? i) % this.others.length;
      const info = this.others[kind].info;
      for (const place of p.places)
        figures[kind].push({ ...place, ...gait(info, p.distance, place.velocity), walk: 1 });
    });
    this.others.forEach((p, kind) => use(p.mesh, figures[kind]));
  }

  /** The first-person camera's place for this motion: metres right, up and back of the feet. */
  eye(motion: PlayerMotion): [number, number, number] {
    return eyePosition(this.player.info, this.player.data, motion);
  }
}

/**
 * The people of one world: loads them in the background, so the world opens at once, and is
 * asked every frame whether they are there yet. The world draws its simple figures until then.
 */
export class PeopleLoader {
  private readonly pipeline: SkinnedPipeline;
  private readonly persons: Lease<readonly Person[]>;
  private people?: People;
  private disposed = false;

  constructor(gpu: Gpu, renderer: CurvedRenderer) {
    this.pipeline = new SkinnedPipeline(gpu, renderer);
    this.persons = share<readonly Person[]>(
      gpu.device,
      "people",
      (cancelled) => loadPersons(gpu, cancelled),
      (persons) => persons.forEach((p) => p.figure.dispose()),
    );
    this.persons.ready
      .then((persons) => {
        if (persons && !this.disposed) this.people = new People(this.pipeline, persons);
      })
      .catch((e: unknown) => console.error("Could not load the realistic people", e));
  }

  /** The people, if the knob asks for them and they have loaded. */
  get(knob: unknown): People | undefined {
    return knob === "simple" ? undefined : this.people;
  }

  /** What to hand the renderer when `get` returned people. */
  get drawers(): readonly PassDrawer[] {
    return [this.pipeline];
  }

  dispose(): void {
    this.disposed = true;
    this.pipeline.dispose();
    this.persons.release();
  }
}
