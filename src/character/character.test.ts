import { describe, expect, it } from "vitest";
import * as S3 from "../math/s3";
import {
  type CharacterPiece,
  HairSpring,
  NECK,
  bob,
  characterPieces,
  coarsePiece,
  partTransforms,
} from "./character";

describe("coarse pieces", () => {
  it("have far fewer triangles in about the same place", () => {
    const triangles = (ps: readonly CharacterPiece[]) =>
      ps.reduce((n, p) => n + p.indices.length / 3, 0);
    const coarse = characterPieces.map((p) => coarsePiece(p, 0.09));
    expect(triangles(coarse)).toBeLessThan(0.2 * triangles(characterPieces));
    const top = (ps: readonly CharacterPiece[]) =>
      Math.max(...ps.flatMap((p) => Array.from(p.positions).filter((_, i) => i % 3 === 1)));
    expect(Math.abs(top(coarse) - top(characterPieces))).toBeLessThan(0.06);
  });
});

describe("character animation", () => {
  it("bobs only while walking, peaking twice per stride", () => {
    expect(bob(0.3, 0)).toBe(0);
    expect(bob(0, 1)).toBeCloseTo(0);
    expect(bob(Math.PI / 2, 1)).toBeGreaterThan(0.02);
    expect(bob(Math.PI / 2, 1)).toBeCloseTo(bob((3 * Math.PI) / 2, 1));
  });

  it("keeps the neck fixed when the head turns", () => {
    const R = 50;
    const pose = { phase: 0, stride: 0, headYaw: 0.5, headPitch: 0.2, hairBack: 0, hairSide: 0 };
    const { head, body } = partTransforms(pose, R);
    const neck = S3.exp(S3.ORIGIN, S3.tangentAtOrigin(NECK[0] / R, NECK[1] / R, NECK[2] / R));
    const a = S3.apply(head, neck);
    const b = S3.apply(body, neck);
    expect(S3.distance(a, b) * R).toBeLessThan(1e-9);
  });

  it("swings the hair back under forward acceleration and settles at rest", () => {
    const s = new HairSpring();
    for (let i = 0; i < 30; i++) s.step(1 / 120, 2, 0, 0);
    expect(s.back).toBeGreaterThan(0.01);
    for (let i = 0; i < 1200; i++) s.step(1 / 120, 0, 0, 0);
    expect(Math.abs(s.back)).toBeLessThan(1e-3);
    expect(Math.abs(s.side)).toBeLessThan(1e-3);
  });
});
