import { FLOATS_PER_BONE, SKINNED_VERTEX_BYTES, type SkinnedData } from "../render/curved/skinned";
import type { PersonInfo } from "./people";

/**
 * People for the worlds that trace a ray per pixel and so can not draw triangles the usual way. Every
 * frame of a person's clips is worked out once, and stored with a tree of boxes (a bounding volume
 * hierarchy) through which a ray finds the triangle it hits in a few dozen steps. The tree is the same for
 * all frames of a person, and only its boxes differ (refitting). See wgsl/traced.wgsl.
 */
export interface TracedPerson {
  /** Everything the shader needs, in 32-bit words; the first HEADER words say where things are. */
  readonly words: Uint32Array<ArrayBuffer>;
}

/** Words at the start: [triangles, vertices, boxes, vertices per frame, boxes per frame, walk frames, idle frames, 0]. */
const HEADER = 8;
/** Most triangles in a leaf. */
const LEAF = 4;
const WORDS_PER_VERTEX = 8;
const WORDS_PER_BOX = 8;

type Data = Omit<SkinnedData, "atlas">;

interface Box {
  /** First triangle of a leaf, or the second child of a branch; its first child comes right after it. */
  readonly link: number;
  /** Triangles in it: 0 for a branch. */
  readonly count: number;
}

/** Sorts triangles into boxes: halved at the median of their longest side, until few are left. */
function plant(centres: Float32Array, order: Uint32Array): Box[] {
  const boxes: Box[] = [];
  const split = (from: number, to: number): void => {
    const at = boxes.length;
    if (to - from <= LEAF) {
      boxes.push({ link: from, count: to - from });
      return;
    }
    const part = order.subarray(from, to);
    let axis = 0;
    let widest = -1;
    for (let a = 0; a < 3; a++) {
      let [low, high] = [Infinity, -Infinity];
      for (const t of part) {
        low = Math.min(low, centres[3 * t + a]);
        high = Math.max(high, centres[3 * t + a]);
      }
      if (high - low > widest) [widest, axis] = [high - low, a];
    }
    part.sort((a, b) => centres[3 * a + axis] - centres[3 * b + axis]);
    const middle = (from + to) >> 1;
    boxes.push({ link: 0, count: 0 });
    split(from, middle);
    boxes[at] = { link: boxes.length, count: 0 };
    split(middle, to);
  };
  split(0, order.length);
  return boxes;
}

/**
 * A person at one level of detail. `idle` lends its standing clip to someone who has none: all of these
 * people have the same bones.
 */
export function tracedPerson(
  info: PersonInfo,
  data: Data,
  lod: number,
  idle: Data = data,
): TracedPerson {
  const before = data.lods.slice(0, lod);
  const firstVertex = before.reduce((n, l) => n + l.vertices, 0);
  const firstIndex = before.reduce((n, l) => n + l.indices, 0);
  const { vertices: count, indices: corners } = data.lods[lod];
  const triangles = corners / 3;
  const view = new DataView(data.vertices.buffer, data.vertices.byteOffset);

  const clips = [
    { from: data, first: 0, frames: data.walkFrames },
    { from: idle, first: idle.walkFrames, frames: idle.idleFrames },
  ];
  const poses = clips.flatMap((c) =>
    Array.from({ length: c.frames }, (_, i) => ({ palette: c.from.palette, frame: c.first + i })),
  );

  // Where each vertex is in each frame, and its normal.
  const placed = poses.map(({ palette, frame }) => {
    const out = new Float32Array(6 * count);
    for (let i = 0; i < count; i++) {
      const at = (firstVertex + i) * SKINNED_VERTEX_BYTES;
      const p = [0, 4, 8].map((o) => view.getFloat32(at + o, true));
      const n = [12, 13, 14].map((o) => view.getInt8(at + o));
      for (let k = 0; k < 4; k++) {
        const weight = view.getUint8(at + 24 + k) / 255;
        if (weight === 0) continue;
        const m = (frame * info.bones + view.getUint8(at + 20 + k)) * FLOATS_PER_BONE;
        for (let r = 0; r < 3; r++) {
          const [a, b, c, d] = palette.subarray(m + 4 * r, m + 4 * r + 4);
          out[6 * i + r] += weight * (a * p[0] + b * p[1] + c * p[2] + d);
          out[6 * i + 3 + r] += weight * (a * n[0] + b * n[1] + c * n[2]);
        }
      }
    }
    return out;
  });

  const index = data.indices.subarray(firstIndex, firstIndex + corners);
  const centres = new Float32Array(3 * triangles);
  for (let c = 0; c < corners; c++)
    for (let a = 0; a < 3; a++)
      centres[3 * Math.floor(c / 3) + a] += placed[0][6 * index[c] + a] / 3;
  const order = Uint32Array.from({ length: triangles }, (_, i) => i);
  const boxes = plant(centres, order);

  const trianglesAt = HEADER;
  const verticesAt = trianglesAt + 4 * triangles;
  const boxesAt = verticesAt + poses.length * count * WORDS_PER_VERTEX;
  const words = new Uint32Array(boxesAt + poses.length * boxes.length * WORDS_PER_BOX);
  const floats = new Float32Array(words.buffer);
  words.set([
    trianglesAt,
    verticesAt,
    boxesAt,
    count,
    boxes.length,
    data.walkFrames,
    idle.idleFrames,
    0,
  ]);
  order.forEach((t, i) => words.set(index.subarray(3 * t, 3 * t + 3), trianglesAt + 4 * i));

  placed.forEach((v, pose) => {
    const base = verticesAt + pose * count * WORDS_PER_VERTEX;
    for (let i = 0; i < count; i++) {
      const at = (firstVertex + i) * SKINNED_VERTEX_BYTES;
      floats.set(v.subarray(6 * i, 6 * i + 3), base + WORDS_PER_VERTEX * i);
      words[base + WORDS_PER_VERTEX * i + 3] = view.getUint32(at + 16, true);
      floats.set(v.subarray(6 * i + 3, 6 * i + 6), base + WORDS_PER_VERTEX * i + 4);
    }
    const root = boxesAt + pose * boxes.length * WORDS_PER_BOX;
    // From the last box back, so that children come before their parents.
    for (let b = boxes.length - 1; b >= 0; b--) {
      const { link, count: inside } = boxes[b];
      const low = [Infinity, Infinity, Infinity];
      const high = [-Infinity, -Infinity, -Infinity];
      const include = (from: Float32Array, lowAt: number, highAt: number): void => {
        for (let a = 0; a < 3; a++) {
          low[a] = Math.min(low[a], from[lowAt + a]);
          high[a] = Math.max(high[a], from[highAt + a]);
        }
      };
      if (inside > 0)
        for (const t of order.subarray(link, link + inside))
          for (let c = 0; c < 3; c++) include(v, 6 * index[3 * t + c], 6 * index[3 * t + c]);
      else
        for (const child of [b + 1, link]) {
          const at = root + child * WORDS_PER_BOX;
          include(floats, at, at + 4);
        }
      const at = root + b * WORDS_PER_BOX;
      floats.set(low, at);
      words[at + 3] = link;
      floats.set(high, at + 4);
      words[at + 7] = inside;
    }
  });
  return { words };
}

/** Joins people to one buffer for the shader, and says at which word each begins. */
export function joinTraced(people: readonly TracedPerson[]): {
  words: Uint32Array<ArrayBuffer>;
  starts: number[];
} {
  const starts: number[] = [];
  let length = 0;
  for (const p of people) {
    starts.push(length);
    length += p.words.length;
  }
  const words = new Uint32Array(length);
  people.forEach((p, i) => words.set(p.words, starts[i]));
  return { words, starts };
}
