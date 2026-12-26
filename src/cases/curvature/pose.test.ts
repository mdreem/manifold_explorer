import { describe, expect, it } from "vitest";
import { identity, multiply } from "../../math/mat4";
import * as S3 from "../../math/s3";
import { spaceOfCurvature } from "../../math/space";
import type { Vec3 } from "../../shell/motion";
import { curvatureOf, frameFromPose, poseFromFrame } from "./pose";

describe("canonical pose", () => {
  const rot = multiply(S3.axisRotation(2, 0, 0.7), S3.axisRotation(2, 1, -0.3));
  const pos: Vec3 = [1.5, -2, 4];
  for (const kappa of [-1, -0.3, 0, 0.4, 1]) {
    it(`round-trips through the space of κ = ${kappa}`, () => {
      const s = spaceOfCurvature(curvatureOf(kappa));
      const back = poseFromFrame(s, frameFromPose(s, { pos, rot }));
      for (let i = 0; i < 3; i++) expect(back.pos[i]).toBeCloseTo(pos[i], 9);
      for (let i = 0; i < 16; i++) expect(back.rot[i]).toBeCloseTo(rot[i], 9);
    });
  }
  it("puts the centre at the origin of every space", () => {
    const s = spaceOfCurvature(curvatureOf(0.8));
    const f = frameFromPose(s, { pos: [0, 0, 0], rot: identity() });
    expect(Array.from(f)).toEqual(Array.from(identity()));
  });
});
