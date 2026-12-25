import * as S3 from "../math/s3";
import { SPHERICAL, type Space } from "../math/space";
import { type MeshData, fromEuclidean, fromEuclideanIn } from "../render/curved/mesh-data";
import data from "./character.json";

/**
 * The gr_raytracer character, decimated to ~5k triangles and split into rigid parts
 * (scripts/character/build_character.py). Walking swings the limbs about hip and shoulder:
 * a cheap procedural gait instead of skinning, since the source has no rig.
 */
export type PartName = "body" | "head" | "hair" | "arm_l" | "arm_r" | "leg_l" | "leg_r";
export type Material = "skin" | "shirt" | "trousers" | "shoes" | "hair" | "eyes";

export interface CharacterPiece {
  readonly part: PartName;
  readonly material: Material;
  readonly colour: [number, number, number];
  /** Metres, x right, y up, z back, feet at y = 0. */
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly indices: Uint16Array;
}

function decode<T extends Float32Array | Uint16Array>(
  b64: string,
  ctor: new (b: ArrayBuffer) => T,
): T {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new ctor(bytes.buffer);
}

export const characterPieces: readonly CharacterPiece[] = data.pieces.map((p) => ({
  part: p.part as PartName,
  material: p.material as Material,
  colour: p.colour as [number, number, number],
  positions: decode(p.positions, Float32Array),
  normals: decode(p.normals, Float32Array),
  indices: decode(p.indices, Uint16Array),
}));

export const HIP_HEIGHT = data.pivots.hip[1];
export const SHOULDER_HEIGHT = data.pivots.shoulder[1];
export const NECK = data.pivots.neck as [number, number, number];
export const CROWN = data.pivots.crown as [number, number, number];
export const CHARACTER_HEIGHT = data.height;
/** gr_raytracer's camera point, 1 cm in front of the face (see build_character.py), metres. */
export const EYE_POINT = [0, 1.629, -0.12] as const;

/**
 * The piece with far fewer triangles, for figures far away: all vertices in one cell of a grid
 * (`cell` metres) become one, their mean, and the triangles that this flattens go.
 */
export function coarsePiece(piece: CharacterPiece, cell: number): CharacterPiece {
  const { positions, normals, indices } = piece;
  const cells = new Map<string, number>();
  const sums: number[][] = [];
  const cellOf = Array.from({ length: positions.length / 3 }, (_, v) => {
    const p = positions.subarray(3 * v, 3 * v + 3);
    const key = Array.from(p, (x) => Math.floor(x / cell)).join();
    let c = cells.get(key);
    if (c === undefined) {
      cells.set(key, (c = sums.length));
      sums.push([0, 0, 0, 0, 0, 0, 0]);
    }
    for (let i = 0; i < 3; i++) {
      sums[c][i] += p[i];
      sums[c][3 + i] += normals[3 * v + i];
    }
    sums[c][6]++;
    return c;
  });
  const kept: number[] = [];
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [indices[t], indices[t + 1], indices[t + 2]].map((v) => cellOf[v]);
    if (a !== b && b !== c && c !== a) kept.push(a, b, c);
  }
  return {
    ...piece,
    positions: new Float32Array(sums.flatMap((s) => s.slice(0, 3).map((x) => x / s[6]))),
    normals: new Float32Array(
      sums.flatMap((s) => {
        const l = Math.hypot(s[3], s[4], s[5]);
        return l > 1e-6 ? [s[3] / l, s[4] / l, s[5] / l] : [0, 1, 0];
      }),
    ),
    indices: new Uint16Array(kept),
  };
}

/** The piece as a mesh around the origin, for a space of radius R (metres); S³ by default. */
export function pieceMesh(piece: CharacterPiece, R: number, space?: Space): MeshData {
  const pos = Array.from(piece.positions, (x) => x / R);
  if (space)
    return fromEuclideanIn(space, pos, Array.from(piece.normals), Array.from(piece.indices));
  return fromEuclidean(pos, Array.from(piece.normals), Array.from(piece.indices));
}

/** Everything that animates a character this frame. Angles in radians, lengths in metres. */
export interface CharacterPose {
  /** Gait phase; one full cycle is two steps. */
  phase: number;
  /** 0 standing … 1 full stride. */
  stride: number;
  /** Head turn (positive to the right) and nod (positive down). */
  headYaw: number;
  headPitch: number;
  /** Hair swing about the crown: backwards (positive) and to the right (positive). */
  hairBack: number;
  hairSide: number;
}

/** Vertical body bounce: up twice per gait cycle, once per step. */
export function bob(phase: number, stride: number): number {
  return 0.035 * stride * (0.5 - 0.5 * Math.cos(2 * phase));
}

const translate = (sp: Space, x: number, y: number, z: number, R: number): S3.S3Isometry =>
  sp.translation(x / R, y / R, z / R) as S3.S3Isometry;

/** Rotation `rot` about a pivot point (metres, character frame). */
function about(sp: Space, pivot: readonly number[], rot: S3.S3Isometry, R: number): S3.S3Isometry {
  const [x, y, z] = pivot;
  return S3.compose(S3.compose(translate(sp, x, y, z, R), rot), translate(sp, -x, -y, -z, R));
}

/**
 * Pose of each part relative to the body frame: the whole figure bounces with the steps, legs
 * swing ±0.5 rad about the hip, arms in opposition about the shoulder, the head turns and nods
 * about the neck, and the hair swings about the crown, on top of the head's motion.
 */
export function partTransforms(
  p: CharacterPose,
  R: number,
  sp: Space = SPHERICAL,
): Record<PartName, S3.S3Isometry> {
  // Rotations about the origin are the same matrices in all three models; only the
  // translations differ. (S3.compose is a plain matrix product.)
  const swing = Math.sin(p.phase) * 0.5 * p.stride;
  const body = translate(sp, 0, bob(p.phase, p.stride), 0, R);
  const on = (m: S3.S3Isometry): S3.S3Isometry => S3.compose(body, m);
  // Rotations in the y–z plane turn about the x axis (swing, nod); x–z about y (head turn);
  // x–y about z (sideways hair swing).
  const limb = (pivotY: number, angle: number): S3.S3Isometry =>
    on(about(sp, [0, pivotY, 0], S3.axisRotation(1, 2, angle), R));
  const head = on(
    about(
      sp,
      NECK,
      S3.compose(S3.axisRotation(2, 0, -p.headYaw), S3.axisRotation(1, 2, -p.headPitch)),
      R,
    ),
  );
  const hair = S3.compose(
    head,
    about(
      sp,
      CROWN,
      S3.compose(S3.axisRotation(1, 2, -p.hairBack), S3.axisRotation(0, 1, p.hairSide)),
      R,
    ),
  );
  return {
    body,
    head,
    hair,
    leg_l: limb(HIP_HEIGHT, swing),
    leg_r: limb(HIP_HEIGHT, -swing),
    arm_l: limb(SHOULDER_HEIGHT, -0.8 * swing),
    arm_r: limb(SHOULDER_HEIGHT, 0.8 * swing),
  };
}

/**
 * Hair as a damped spring hanging from the crown: forces from the body's acceleration make it
 * lag behind when starting, flick forward when stopping, swing out in turns and bounce with
 * the steps. Integrated in the fixed simulation step.
 */
export class HairSpring {
  back = 0;
  side = 0;
  private vBack = 0;
  private vSide = 0;

  /**
   * @param forwardAccel m/s² along the heading
   * @param lateralAccel m/s² to the right (centripetal in a turn)
   * @param verticalAccel m/s² upwards (step bounce, jumps)
   */
  step(h: number, forwardAccel: number, lateralAccel: number, verticalAccel: number): void {
    const k = 70; // stiffness, 1/s²
    const c = 7; // damping, 1/s
    const g = 0.06; // rad per m/s² of forcing
    const aBack =
      -k * this.back - c * this.vBack + k * g * (forwardAccel + 0.5 * Math.abs(verticalAccel));
    // A turn to the right pushes the hair out to the left.
    const aSide = -k * this.side - c * this.vSide - k * g * lateralAccel;
    this.vBack += aBack * h;
    this.vSide += aSide * h;
    this.back = Math.max(-0.35, Math.min(0.6, this.back + this.vBack * h));
    this.side = Math.max(-0.4, Math.min(0.4, this.side + this.vSide * h));
  }
}
