import { type Vec4, vec4 } from "./vec4";

/**
 * 4×4 matrices as Float64Array(16), column-major like WGSL: m[4·col + row].
 * Column j is the image of the basis vector e_j.
 */
export type Mat4 = Float64Array;

export function identity(): Mat4 {
  const m = new Float64Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
}

export function fromColumns(c0: Vec4, c1: Vec4, c2: Vec4, c3: Vec4): Mat4 {
  const m = new Float64Array(16);
  m.set(c0, 0);
  m.set(c1, 4);
  m.set(c2, 8);
  m.set(c3, 12);
  return m;
}

export function column(m: Mat4, j: number): Vec4 {
  return m.slice(4 * j, 4 * j + 4);
}

/** a · b, written to `r` if given: making the array is most of the cost of a product. */
export function multiply(a: Mat4, b: Mat4, r: Mat4 = new Float64Array(16)): Mat4 {
  for (let c = 0; c < 4; c++) {
    const b0 = b[4 * c],
      b1 = b[4 * c + 1],
      b2 = b[4 * c + 2],
      b3 = b[4 * c + 3];
    for (let row = 0; row < 4; row++) {
      r[4 * c + row] = a[row] * b0 + a[4 + row] * b1 + a[8 + row] * b2 + a[12 + row] * b3;
    }
  }
  return r;
}

export function transpose(m: Mat4): Mat4 {
  const r = new Float64Array(16);
  for (let c = 0; c < 4; c++) for (let row = 0; row < 4; row++) r[4 * row + c] = m[4 * c + row];
  return r;
}

export function transformVec(m: Mat4, v: Vec4): Vec4 {
  return vec4(
    m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12] * v[3],
    m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13] * v[3],
    m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14] * v[3],
    m[3] * v[0] + m[7] * v[1] + m[11] * v[2] + m[15] * v[3],
  );
}

export function determinant(m: Mat4): number {
  const a = (c: number, r: number): number => m[4 * c + r];
  let det = 0;
  for (let c = 0; c < 4; c++) {
    const cols = [0, 1, 2, 3].filter((x) => x !== c);
    const minor =
      a(cols[0], 1) * (a(cols[1], 2) * a(cols[2], 3) - a(cols[2], 2) * a(cols[1], 3)) -
      a(cols[1], 1) * (a(cols[0], 2) * a(cols[2], 3) - a(cols[2], 2) * a(cols[0], 3)) +
      a(cols[2], 1) * (a(cols[0], 2) * a(cols[1], 3) - a(cols[1], 2) * a(cols[0], 3));
    det += (c % 2 === 0 ? 1 : -1) * a(c, 0) * minor;
  }
  return det;
}

/** Largest absolute entry of MᵀGM − G, with G = diag(signature): 0 for exact isometries. */
export function orthogonalityError(m: Mat4, signature: Vec4 = vec4(1, 1, 1, 1)): number {
  let err = 0;
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += m[4 * i + k] * signature[k] * m[4 * j + k];
      err = Math.max(err, Math.abs(s - (i === j ? signature[i] : 0)));
    }
  }
  return err;
}

/** Copies into a Float32Array (for GPU upload) at `offset`. */
export function writeF32(m: Mat4, out: Float32Array, offset = 0): void {
  for (let i = 0; i < 16; i++) out[offset + i] = m[i];
}
