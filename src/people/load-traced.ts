import { mipChain } from "../render/curved/skinned";
import { type Lease, share } from "../shell/shared";
import { type PersonInfo, fetchPerson, fetchPersonInfos } from "./people";
import { joinTraced, tracedPerson } from "./traced";

/** People for worlds that trace rays, on the graphics card: see traced.ts. */
export interface TracedPeople {
  readonly infos: readonly PersonInfo[];
  /** `people` of wgsl/traced.wgsl, and the word at which each person begins. */
  readonly buffer: GPUBuffer;
  readonly starts: readonly number[];
  /** Their looks, one layer each. */
  readonly looks: GPUTexture;
}

/** The level of detail that rays meet: some 1800 triangles, of which a ray tests a few. */
const LEVEL = 1;

async function load(
  device: GPUDevice,
  ids: readonly string[],
  cancelled: () => boolean,
): Promise<TracedPeople | undefined> {
  const all = await fetchPersonInfos();
  const find = (test: (i: PersonInfo) => boolean): PersonInfo => {
    const info = all.find(test);
    if (!info) throw new Error("people.json lacks someone");
    return info;
  };
  // Only the player's avatar has a standing clip, and lends it to the others.
  const player = await fetchPerson(find((i) => i.player !== undefined));
  const people = await Promise.all(
    ids.map((id) => (id === player.info.id ? player : fetchPerson(find((i) => i.id === id)))),
  );
  const chains = await Promise.all(people.map((p) => mipChain(p.atlas)));
  const close = (): void => {
    for (const m of [player.atlas, ...chains.flat()]) m.close();
  };
  if (cancelled()) {
    close();
    return undefined;
  }
  const { words, starts } = joinTraced(
    people.map((p) => tracedPerson(p.info, p.data, LEVEL, player.data)),
  );
  const buffer = device.createBuffer({
    label: "traced people",
    size: words.byteLength,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(buffer, 0, words);
  const [{ width, height }] = chains[0];
  const looks = device.createTexture({
    label: "looks of traced people",
    size: [width, height, people.length],
    mipLevelCount: chains[0].length,
    format: "rgba8unorm",
    usage:
      GPUTextureUsage.TEXTURE_BINDING |
      GPUTextureUsage.COPY_DST |
      GPUTextureUsage.RENDER_ATTACHMENT,
  });
  chains.forEach((chain, z) =>
    chain.forEach((source, mipLevel) =>
      device.queue.copyExternalImageToTexture(
        { source },
        { texture: looks, mipLevel, origin: [0, 0, z] },
        [source.width, source.height],
      ),
    ),
  );
  close();
  return { infos: people.map((p) => p.info), buffer, starts, looks };
}

/** Takes a share in these people, in this order. */
export const tracedPeople = (device: GPUDevice, ids: readonly string[]): Lease<TracedPeople> =>
  share<TracedPeople>(
    device,
    `traced people ${ids.join(" ")}`,
    (cancelled) => load(device, ids, cancelled),
    (p) => {
      p.buffer.destroy();
      p.looks.destroy();
    },
  );
