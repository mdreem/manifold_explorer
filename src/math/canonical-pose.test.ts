import { describe, expect, it } from "vitest";
import {
  type CanonicalPose,
  frameFromPose,
  parsePose,
  poseFromFrame,
  poseNumbers,
} from "./canonical-pose";
import { identity, multiply } from "./mat4";
import * as S3 from "./s3";
import { HYPERBOLIC, parseFrame, spaceOfCurvature } from "./space";

describe("canonical pose", () => {
  const rot = multiply(S3.axisRotation(2, 0, 0.7), S3.axisRotation(2, 1, -0.3));
  const pos: CanonicalPose["pos"] = [1.5, -2, 4];
  for (const K of [-0.06, -0.02, 0, 0.03, 0.06]) {
    it(`round-trips through the space of curvature ${K}`, () => {
      const s = spaceOfCurvature(K);
      const back = poseFromFrame(s, frameFromPose(s, { pos, rot }));
      for (let i = 0; i < 3; i++) expect(back.pos[i]).toBeCloseTo(pos[i], 9);
      for (let i = 0; i < 16; i++) expect(back.rot[i]).toBeCloseTo(rot[i], 9);
    });
  }
  it("puts the centre at the origin of every space", () => {
    const s = spaceOfCurvature(0.05);
    const f = frameFromPose(s, { pos: [0, 0, 0], rot: identity() });
    expect(Array.from(f)).toEqual(Array.from(identity()));
  });
  it("survives six digits far out in H³, where the frame itself does not", () => {
    const s = { space: HYPERBOLIC, unit: 1 };
    const digits = (xs: ArrayLike<number>) => Array.from(xs, (x) => Number(x.toPrecision(6)));
    const far: CanonicalPose = { pos: [5, -4, 7], rot };
    const frame = frameFromPose(s, far);
    const back = parsePose(digits(poseNumbers(poseFromFrame(s, frame))))!;
    // The way from one frame to the other, seen by the viewer.
    const off = multiply(s.space.inverse(frame), frameFromPose(s, back));
    for (let i = 0; i < 16; i++) expect(Math.abs(off[i] - (i % 5 ? 0 : 1))).toBeLessThan(0.1);
    const repaired = parseFrame(HYPERBOLIC, digits(frame));
    const lost = repaired && multiply(s.space.inverse(frame), repaired);
    expect(!lost || Math.abs(lost[15] - 1) > 0.1).toBe(true);
  });
});
