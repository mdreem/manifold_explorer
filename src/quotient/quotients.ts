import { type Mat4, identity, multiply, transformVec, transpose } from "../math/mat4";
import { leftMultiplication } from "../math/quat";
import { FLAT, HYPERBOLIC, SPHERICAL, type Space } from "../math/space";
import { type Vec4, normalize, sub, vec4 } from "../math/vec4";

/**
 * Closed spaces as quotients of S³, E³ (and later H³) by a discrete group of isometries, after
 * gr_raytracer's geometry/quotient.rs. The quotient is drawn the way it looks from inside: one
 * copy of the scene per element of the group (per copy of the fundamental domain), all in the
 * cover. The camera lives in the fundamental domain and is carried back through the paired face
 * when it leaves.
 */

/** A face of the fundamental domain: points X of the model inside have normal · X ≤ 0. */
export interface Face {
  readonly normal: Vec4;
  /** Carries a point that left through this face back in through the paired face. */
  readonly pairing: Mat4;
  /** The face's colour class: the two faces of a glued pair share it. */
  readonly pair: number;
}

export interface Quotient {
  readonly space: Space;
  readonly faces: readonly Face[];
  /** Whether −1 is in the group (S³ only): then the antipodal images are copies too. */
  readonly containsAntipode: boolean;
  /** Distance from the domain's centre to its farthest corner (at most π in S³). */
  readonly circumradius: number;
  /** Finite order of the group, or undefined for the infinite flat groups. */
  readonly order?: number;
}

/** A copy of the fundamental domain: the isometry g placing it, and walls crossed to reach it. */
export interface Copy {
  readonly g: Mat4;
  readonly walls: number;
}

export const SPACES = {
  "3-torus": "three-torus",
  "Half-turn space": "half-turn",
  "Mirror flip (Klein-like)": "mirror-flip",
  "Quaternionic S³/Q8": "quaternionic",
  "Poincaré dodecahedral S³/I*": "poincare",
  "Lens space L(p,1)": "lens",
  "Seifert–Weber space (H³)": "seifert-weber",
  "Right-angled dodecahedra (H³ mirror room)": "right-angled",
} as const;
export type SpaceId = (typeof SPACES)[keyof typeof SPACES];

const PHI = (1 + Math.sqrt(5)) / 2;

/**
 * gr_raytracer's quaternion s + ai + bj + ck in our coordinates. Our points relate to gr's
 * embedding (x0, x1, x2, x3) by (x, y, z, w) = (x1, −x2, −x3, x0), which is the automorphism
 * q ↦ i·q·i⁻¹ of the quaternions; so gr's left multiplication by g is ours by that image.
 */
function fromGr(s: number, a: number, b: number, c: number): Vec4 {
  return vec4(a, -b, -c, s);
}

function quaternionic(): Vec4[] {
  const r: Vec4[] = [];
  for (const sign of [1, -1]) {
    r.push(fromGr(sign, 0, 0, 0), fromGr(0, sign, 0, 0), fromGr(0, 0, sign, 0));
    r.push(fromGr(0, 0, 0, sign));
  }
  return r;
}

function lens(p: number): Vec4[] {
  return Array.from({ length: p }, (_, k) =>
    fromGr(Math.cos((2 * Math.PI * k) / p), 0, 0, Math.sin((2 * Math.PI * k) / p)),
  );
}

function evenPermutations(): number[][] {
  const out: number[][] = [];
  for (let a = 0; a < 4; a++)
    for (let b = 0; b < 4; b++)
      for (let c = 0; c < 4; c++)
        for (let d = 0; d < 4; d++) {
          const p = [a, b, c, d];
          if (new Set(p).size < 4) continue;
          let inv = 0;
          for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) if (p[i] > p[j]) inv++;
          if (inv % 2 === 0) out.push(p);
        }
  return out;
}

/** The 120 unit quaternions of the binary icosahedral group, in gr's order (scalar first). */
function binaryIcosahedralGr(): number[][] {
  const e: number[][] = [];
  for (let axis = 0; axis < 4; axis++)
    for (const sign of [1, -1]) {
      const v = [0, 0, 0, 0];
      v[axis] = sign;
      e.push(v);
    }
  for (let signs = 0; signs < 16; signs++)
    e.push([0, 1, 2, 3].map((i) => (signs & (1 << i) ? -0.5 : 0.5)));
  const values = [PHI, 1, 1 / PHI, 0];
  for (const perm of evenPermutations())
    for (let signs = 0; signs < 8; signs++) {
      const v = [0, 0, 0, 0];
      perm.forEach((slot, k) => (v[slot] = values[k] / 2));
      for (let k = 0; k < 3; k++) if (signs & (1 << k)) v[perm[k]] = -v[perm[k]];
      e.push(v);
    }
  return e;
}

function qmulGr(a: number[], b: number[]): number[] {
  return [
    a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
    a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
    a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
  ];
}

/** I*, turned as gr_raytracer turns it so that a face of the dodecahedron faces +z there. */
function poincare(): Vec4[] {
  const towards = [0, 1, 1 / PHI];
  const angle = Math.acos(towards[2] / Math.hypot(...towards));
  const r = [Math.cos(angle / 2), Math.sin(angle / 2), 0, 0];
  const rc = [r[0], -r[1], -r[2], -r[3]];
  return binaryIcosahedralGr().map((g) => {
    const q = qmulGr(qmulGr(r, g), rc);
    return fromGr(q[0], q[1], q[2], q[3]);
  });
}

/**
 * The Dirichlet domain of a finite group of unit quaternions acting by left multiplication:
 * the points nearer the origin than any other image of it. Its faces bisect the origin and its
 * nearest images g; the face towards g is glued by g⁻¹.
 */
function sphericalQuotient(elements: Vec4[]): Quotient {
  const one = vec4(0, 0, 0, 1);
  const others = elements.filter((g) => Math.abs(g[3] - 1) > 1e-9);
  const nearest = Math.max(...others.map((g) => g[3]));
  const faceElements = others.filter((g) => g[3] > nearest - 1e-9);
  const pairOf = new Map<number, number>();
  const faces = faceElements.map((g, i) => {
    let pair = pairOf.get(i);
    if (pair === undefined) {
      pair = pairOf.size === 0 ? 0 : Math.max(...pairOf.values()) + 1;
      const j = faceElements.findIndex(
        (h) => Math.hypot(h[0] + g[0], h[1] + g[1], h[2] + g[2], h[3] - g[3]) < 1e-9,
      );
      pairOf.set(i, pair);
      pairOf.set(j, pair);
    }
    return {
      normal: normalize(sub(g, one)),
      pairing: transpose(leftMultiplication(g)),
      pair,
    };
  });
  return {
    space: SPHERICAL,
    faces,
    containsAntipode: elements.some((g) => Math.abs(g[3] + 1) < 1e-9),
    circumradius: Math.PI,
    order: elements.length,
  };
}

/** The cube of side `size` around the origin with gr_raytracer's flat gluings. */
function cubeQuotient(kind: "three-torus" | "half-turn" | "mirror-flip", size: number): Quotient {
  const faces: Face[] = [];
  for (let axis = 0; axis < 3; axis++) {
    for (const sign of [1, -1]) {
      const out = [0, 0, 0];
      out[axis] = sign;
      const pairing = identity();
      if (axis === 2 && kind === "half-turn") pairing[0] = pairing[5] = -1;
      if (axis === 2 && kind === "mirror-flip") pairing[0] = -1;
      // A rigid motion fixing the axis through the centre, then the shift across the cube.
      for (let i = 0; i < 3; i++) pairing[12 + i] = -size * out[i];
      faces.push({ normal: vec4(out[0], out[1], out[2], -size / 2), pairing, pair: axis });
    }
  }
  return { space: FLAT, faces, containsAntipode: false, circumradius: (size * Math.sqrt(3)) / 2 };
}

/**
 * The 12 face axes of a dodecahedron, turned as gr_raytracer's hyperbolic_quotient.rs turns
 * them (one face towards +z there), in our axes (x, −y, −z).
 */
export function dodecahedronAxes(): number[][] {
  const axes: number[][] = [];
  for (const [a, b] of [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ])
    axes.push([0, a, b / PHI], [a / PHI, 0, b], [a, b / PHI, 0]);
  const towards = [0, 1, 1 / PHI];
  const angle = Math.acos(towards[2] / Math.hypot(...towards));
  const c = Math.cos(angle),
    s = Math.sin(angle);
  return axes.map((v) => {
    const n = Math.hypot(...v);
    const [x, y, z] = [v[0] / n, v[1] / n, v[2] / n];
    // Rotation about x by `angle`, then gr's axes into ours.
    return [x, -(c * y - s * z), -(s * y + c * z)];
  });
}

/** Inradius of the regular dodecahedron in H³ (unit curvature radius) with this dihedral angle. */
export function dodecahedronInradius(dihedral: number): number {
  const cosTheta = 1 / Math.sqrt(5);
  return Math.acosh(Math.sqrt((1 + Math.cos(dihedral)) / (1 - cosTheta)));
}

/** Rotation of R⁴ about the 3-axis a (fixing w) by angle t, right-handed. */
function axisRotation3(a: readonly number[], t: number): Mat4 {
  const c = Math.cos(t),
    s = Math.sin(t),
    C = 1 - c;
  const [x, y, z] = a;
  const m = identity();
  // Columns are the images of e_x, e_y, e_z (Rodrigues).
  m.set([c + x * x * C, y * x * C + z * s, z * x * C - y * s, 0], 0);
  m.set([x * y * C - z * s, c + y * y * C, z * y * C + x * s, 0], 4);
  m.set([x * z * C + y * s, y * z * C - x * s, c + z * z * C, 0], 8);
  return m;
}

/**
 * Dodecahedra in H³. A face with axis a at distance r is the hyperplane ⟨X, m⟩ = 0 for the
 * spacelike unit m = (cosh r·a, sinh r) (Minkowski product, w timelike); inside, ⟨X, m⟩ ≤ 0,
 * which as a Euclidean dot is (cosh r·a, −sinh r)·X ≤ 0.
 *  - Seifert–Weber: dihedral angle 72°, opposite faces glued after a 3/10 turn.
 *  - Right-angled: dihedral angle 90°, every face a mirror; the copies tile H³ as the {5,3,4}
 *    honeycomb (an orbifold, not a manifold).
 */
function hyperbolicQuotient(kind: "seifert-weber" | "right-angled"): Quotient {
  const axes = dodecahedronAxes();
  const r = dodecahedronInradius(kind === "seifert-weber" ? (2 * Math.PI) / 5 : Math.PI / 2);
  const ch = Math.cosh(r),
    sh = Math.sinh(r);
  const pairs: number[] = [];
  const faces = axes.map((a, i) => {
    const opposite = axes.findIndex(
      (b) => Math.hypot(a[0] + b[0], a[1] + b[1], a[2] + b[2]) < 1e-9,
    );
    const pair = Math.min(i, opposite);
    if (!pairs.includes(pair)) pairs.push(pair);
    const normal = vec4(ch * a[0], ch * a[1], ch * a[2], -sh);
    let pairing: Mat4;
    if (kind === "seifert-weber") {
      pairing = multiply(
        HYPERBOLIC.translation(-2 * r * a[0], -2 * r * a[1], -2 * r * a[2]),
        axisRotation3(a, (3 * Math.PI) / 5),
      );
    } else {
      // Reflection X ↦ X − 2⟨X, m⟩·m in the face's hyperplane.
      const m = [ch * a[0], ch * a[1], ch * a[2], sh];
      const eta = [1, 1, 1, -1];
      pairing = identity();
      for (let col = 0; col < 4; col++)
        for (let row = 0; row < 4; row++) pairing[4 * col + row] -= 2 * m[row] * eta[col] * m[col];
    }
    return { normal, pairing, pair };
  });
  // One colour per opposite pair (Seifert–Weber) or per face pair class (mirror room).
  const index = new Map(pairs.map((p, i) => [p, i]));
  return {
    space: HYPERBOLIC,
    faces: faces.map((f) => ({ ...f, pair: index.get(f.pair)! })),
    containsAntipode: false,
    // The ray to a corner makes an angle with cos = 0.7947 with the axes of its three faces.
    circumradius: Math.atanh(Math.tanh(r) / Math.sqrt((5 + 2 * Math.sqrt(5)) / 15)),
  };
}

export function buildQuotient(id: SpaceId, opts: { size: number; p: number }): Quotient {
  switch (id) {
    case "three-torus":
    case "half-turn":
    case "mirror-flip":
      return cubeQuotient(id, opts.size);
    case "quaternionic":
      return sphericalQuotient(quaternionic());
    case "poincare":
      return sphericalQuotient(poincare());
    case "lens":
      return sphericalQuotient(lens(Math.max(2, Math.round(opts.p))));
    case "seifert-weber":
    case "right-angled":
      return hyperbolicQuotient(id);
  }
}

/** How far outside the domain a point is: the largest normal · X, positive outside. */
export function outside(q: Quotient, x: Vec4): number {
  return Math.max(
    ...q.faces.map(
      (f) => f.normal[0] * x[0] + f.normal[1] * x[1] + f.normal[2] * x[2] + f.normal[3] * x[3],
    ),
  );
}

/** From the corner of the largest flat cell to inside the smallest one it is 15 walls. */
const MOST_WALLS = 64;

/**
 * Carries a frame (columns right, up, back, position) that left the domain back into it by the
 * pairings of the faces it left through. Returns the isometry applied.
 */
export function wrap(q: Quotient, frame: Mat4): { frame: Mat4; moved: Mat4 } {
  let moved = identity();
  for (let n = 0; n < MOST_WALLS; n++) {
    const x = vec4(frame[12], frame[13], frame[14], frame[15]);
    let worst = -1;
    let worstValue = 1e-12;
    q.faces.forEach((f, i) => {
      const v = f.normal[0] * x[0] + f.normal[1] * x[1] + f.normal[2] * x[2] + f.normal[3] * x[3];
      if (v > worstValue) {
        worst = i;
        worstValue = v;
      }
    });
    if (worst < 0) break;
    frame = multiply(q.faces[worst].pairing, frame);
    moved = multiply(q.faces[worst].pairing, moved);
  }
  return { frame, moved };
}

/**
 * The copies of the domain within geodesic distance `reach` of the origin (all of them for a
 * finite group), found breadth first across the faces, so `walls` counts the walls a straight
 * look from the centre crosses to reach each copy.
 */
export function copies(q: Quotient, reach: number, limit = 4000): Copy[] {
  const origin = vec4(0, 0, 0, 1);
  const key = (g: Mat4): string => {
    const p = transformVec(g, origin);
    const t = transformVec(g, vec4(0.31, 0.17, 0.11, 1));
    return [...p, ...t].map((v) => Math.round(v * 1e6)).join(",");
  };
  const seen = new Set<string>([key(identity())]);
  const out: Copy[] = [{ g: identity(), walls: 0 }];
  for (let i = 0; i < out.length && out.length < limit; i++) {
    const { g, walls } = out[i];
    for (const f of q.faces) {
      // Beyond face f of the copy g·D lies the copy g·P_f⁻¹·D; P_f⁻¹ is the paired face's pairing,
      // and every pairing appears, so stepping by each pairing covers all neighbours.
      const h = multiply(g, f.pairing);
      const k = key(h);
      if (seen.has(k)) continue;
      seen.add(k);
      if (q.order === undefined && q.space.distanceFromOrigin(transformVec(h, origin)) > reach)
        continue;
      out.push({ g: h, walls: walls + 1 });
    }
  }
  return out;
}
