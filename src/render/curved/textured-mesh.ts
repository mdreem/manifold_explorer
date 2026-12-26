/**
 * Bytes per vertex: position f32×3, normal and 1 for a part of a wheel snorm8×4, uv f32×2, then layer, shade, tint and rank
 * u8×4, and root f32×3.
 */
export const TEXTURED_VERTEX_BYTES = 40;

/** A mesh in its own flat space (metres), y up, standing on the ground at the origin. */
export interface TexturedMeshData {
  readonly vertices: Uint8Array<ArrayBuffer>;
  readonly indices: Uint32Array<ArrayBuffer>;
}

/** An upright cylinder round everything in a mesh, from the ground (or below) up. */
export interface Bounds {
  readonly radius: number;
  readonly top: number;
}

export function boundsOf({ vertices }: TexturedMeshData): Bounds {
  const at = new DataView(vertices.buffer, vertices.byteOffset, vertices.byteLength);
  let radius = 0;
  let top = 0;
  for (let i = 0; i < vertices.byteLength; i += TEXTURED_VERTEX_BYTES) {
    const [x, y, z] = [0, 4, 8].map((o) => at.getFloat32(i + o, true));
    radius = Math.max(radius, Math.hypot(x, z));
    top = Math.max(top, y);
  }
  return { radius, top };
}

export type P3 = readonly [number, number, number];

export const add = (a: P3, b: P3, s = 1): P3 => [a[0] + s * b[0], a[1] + s * b[1], a[2] + s * b[2]];
export const dot = (a: P3, b: P3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: P3, b: P3): P3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const norm = (a: P3): number => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: P3): P3 => {
  const l = norm(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const mix = (a: P3, b: P3, t: number): P3 => [
  a[0] + t * (b[0] - a[0]),
  a[1] + t * (b[1] - a[1]),
  a[2] + t * (b[2] - a[2]),
];

/** How a surface looks: a layer of the texture array, and two weights from 0 to 1. */
export interface Surface {
  readonly layer: number;
  /** Light that reaches it: 1 in the open, less in a crown or under eaves. */
  readonly shade?: number;
  /** How much of the instance's tint it takes on. */
  readonly tint?: number;
}

/**
 * A leaf card that a thing can do without when it is far away: the lower its rank (0–1), the
 * longer it stays. It shrinks into its root, and those that stay grow (see textured.wgsl).
 */
export interface Prunable {
  readonly rank: number;
  readonly root: P3;
}

/** A part of a wheel that turns about the axis x through `root`, which is its radius above the road. */
export interface Turning {
  readonly wheel: true;
  readonly root: P3;
}

const FLOATS = 16;

export class TexturedMeshBuilder {
  private readonly v: number[] = [];
  private readonly i: number[] = [];

  get triangles(): number {
    return this.i.length / 3;
  }

  vertex(p: P3, n: P3, u: number, v: number, s: Surface, on?: Prunable | Turning): number {
    this.v.push(...p, ...n, u, v, s.layer, s.shade ?? 1, s.tint ?? 0);
    const wheel = on !== undefined && "wheel" in on;
    this.v.push(on && !wheel ? (on as Prunable).rank : 0, ...(on?.root ?? p), wheel ? 1 : 0);
    return this.v.length / FLOATS - 1;
  }

  triangle(a: number, b: number, c: number): void {
    this.i.push(a, b, c);
  }

  build(): TexturedMeshData {
    const count = this.v.length / FLOATS;
    const vertices = new Uint8Array(count * TEXTURED_VERTEX_BYTES);
    const out = new DataView(vertices.buffer);
    for (let k = 0; k < count; k++) {
      const at = k * TEXTURED_VERTEX_BYTES;
      const [px, py, pz, nx, ny, nz, u, v, layer, shade, tint, rank, rx, ry, rz, wheel] =
        this.v.slice(FLOATS * k, FLOATS * (k + 1));
      [px, py, pz].forEach((x, j) => out.setFloat32(at + 4 * j, x, true));
      [nx, ny, nz, wheel].forEach((x, j) => out.setInt8(at + 12 + j, Math.round(127 * x)));
      out.setFloat32(at + 16, u, true);
      out.setFloat32(at + 20, v, true);
      [layer, 255 * shade, 255 * tint, 255 * rank].forEach((x, j) =>
        out.setUint8(at + 24 + j, Math.round(x)),
      );
      [rx, ry, rz].forEach((x, j) => out.setFloat32(at + 28 + 4 * j, x, true));
    }
    return { vertices, indices: new Uint32Array(this.i) };
  }
}
