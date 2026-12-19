/** 4-vectors in R⁴ as Float64Array(4): (x, y, z, w). Plain functions, new arrays out. */
export type Vec4 = Float64Array;

export function vec4(x = 0, y = 0, z = 0, w = 0): Vec4 {
  const v = new Float64Array(4);
  v[0] = x;
  v[1] = y;
  v[2] = z;
  v[3] = w;
  return v;
}

export function clone(a: Vec4): Vec4 {
  return Float64Array.from(a);
}

export function add(a: Vec4, b: Vec4): Vec4 {
  return vec4(a[0] + b[0], a[1] + b[1], a[2] + b[2], a[3] + b[3]);
}

export function sub(a: Vec4, b: Vec4): Vec4 {
  return vec4(a[0] - b[0], a[1] - b[1], a[2] - b[2], a[3] - b[3]);
}

export function scale(a: Vec4, s: number): Vec4 {
  return vec4(a[0] * s, a[1] * s, a[2] * s, a[3] * s);
}

/** a·s + b·t */
export function combine(a: Vec4, s: number, b: Vec4, t: number): Vec4 {
  return vec4(a[0] * s + b[0] * t, a[1] * s + b[1] * t, a[2] * s + b[2] * t, a[3] * s + b[3] * t);
}

export function dot(a: Vec4, b: Vec4): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
}

export function length(a: Vec4): number {
  return Math.sqrt(dot(a, a));
}

export function normalize(a: Vec4): Vec4 {
  const l = length(a);
  return l > 0 ? scale(a, 1 / l) : clone(a);
}

/** Removes from `v` its components along the orthonormal vectors `basis`. */
export function orthogonalize(v: Vec4, ...basis: Vec4[]): Vec4 {
  let r = clone(v);
  for (const b of basis) r = combine(r, 1, b, -dot(r, b));
  return r;
}

/**
 * The 4D "cross product" of three vectors: the vector orthogonal to all three, with length
 * the 3-volume they span and orientation such that det(a, b, c, result) > 0.
 */
export function cross3(a: Vec4, b: Vec4, c: Vec4): Vec4 {
  const m = (i: number, j: number, k: number): number =>
    a[i] * (b[j] * c[k] - b[k] * c[j]) -
    a[j] * (b[i] * c[k] - b[k] * c[i]) +
    a[k] * (b[i] * c[j] - b[j] * c[i]);
  return vec4(-m(1, 2, 3), m(0, 2, 3), -m(0, 1, 3), m(0, 1, 2));
}

/** Completes orthonormal vectors to an orthonormal basis of R⁴ (Gram–Schmidt on e_x..e_w). */
export function completeBasis(...given: Vec4[]): Vec4[] {
  const out = [...given];
  for (let i = 0; i < 4 && out.length < 4; i++) {
    const e = vec4();
    e[i] = 1;
    const r = orthogonalize(orthogonalize(e, ...out), ...out);
    if (length(r) > 1e-6) out.push(normalize(r));
  }
  return out;
}
