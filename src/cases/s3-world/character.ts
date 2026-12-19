import * as S3 from "../../math/s3";
import { type MeshData, fromEuclidean } from "../../render/curved/mesh-data";
import data from "./character.json";

/**
 * The gr_raytracer character, decimated to ~5k triangles and split into rigid parts
 * (scripts/character/build_character.py). Walking swings the limbs about hip and shoulder:
 * a cheap procedural gait instead of skinning, since the source has no rig.
 */
export type PartName = "body" | "arm_l" | "arm_r" | "leg_l" | "leg_r";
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
export const CHARACTER_HEIGHT = data.height;

/** The piece as a mesh on S³ around the origin, for a space of radius R (metres). */
export function pieceMesh(piece: CharacterPiece, R: number): MeshData {
  const pos = Array.from(piece.positions, (x) => x / R);
  return fromEuclidean(pos, Array.from(piece.normals), Array.from(piece.indices));
}

/**
 * Pose of each part relative to the body frame for gait phase φ and stride amount s ∈ [0, 1]:
 * legs swing ±0.5 rad about the hip, arms in opposition about the shoulder.
 */
export function partTransforms(
  phase: number,
  stride: number,
  R: number,
): Record<PartName, S3.S3Isometry> {
  const swing = Math.sin(phase) * 0.5 * stride;
  const about = (height: number, angle: number): S3.S3Isometry => {
    const up = S3.translation(S3.tangentAtOrigin(0, height / R, 0));
    const down = S3.translation(S3.tangentAtOrigin(0, -height / R, 0));
    // Rotation in the y–z plane: about the x axis through the pivot.
    return S3.compose(S3.compose(up, S3.axisRotation(1, 2, angle)), down);
  };
  return {
    body: S3.axisRotation(0, 1, 0),
    leg_l: about(HIP_HEIGHT, swing),
    leg_r: about(HIP_HEIGHT, -swing),
    arm_l: about(SHOULDER_HEIGHT, -0.8 * swing),
    arm_r: about(SHOULDER_HEIGHT, 0.8 * swing),
  };
}
