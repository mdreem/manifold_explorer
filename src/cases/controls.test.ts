import { describe, expect, it } from "vitest";
import { type Mat4, column } from "../math/mat4";
import * as S3 from "../math/s3";
import { SPHERICAL } from "../math/space";
import { type Vec4, dot, normalize, sub, vec4 } from "../math/vec4";
import { applyLook, flyStep } from "../shell/flight-step";
import { type WallPose, turn, walk, wallFrame } from "../ground/sphere-wall";

/** Direction (at the old position) in which a frame's position moved, as a unit 4-vector. */
function moved(before: S3.S3Isometry, after: S3.S3Isometry): Vec4 {
  return normalize(sub(S3.framePosition(after), S3.framePosition(before)));
}
const right = (f: S3.S3Isometry): Vec4 => column(f, 0);
const up = (f: S3.S3Isometry): Vec4 => column(f, 1);
const forward = (f: S3.S3Isometry): Vec4 => {
  const b = column(f, 2);
  return vec4(-b[0], -b[1], -b[2], -b[3]);
};

describe("flight controls", () => {
  const start = S3.lookAt(S3.ORIGIN, S3.point(vec4(0.2, 0.1, -1, 1)), vec4(0, 1, 0, 0));
  const fly = (move: [number, number, number]): S3.S3Isometry => {
    const v = [0, 0, 0];
    let f: Mat4 = start;
    for (let i = 0; i < 60; i++) f = flyStep(SPHERICAL, 10, f, v, move, 1 / 60);
    return f as S3.S3Isometry;
  };

  it("W moves forward, D right, Space up", () => {
    expect(dot(moved(start, fly([0, 0, 1])), forward(start))).toBeGreaterThan(0.99);
    expect(dot(moved(start, fly([1, 0, 0])), right(start))).toBeGreaterThan(0.99);
    expect(dot(moved(start, fly([0, 1, 0])), up(start))).toBeGreaterThan(0.99);
  });

  it("mouse right turns right, mouse up looks up, E rolls clockwise", () => {
    expect(dot(forward(applyLook(start, [0.1, 0, 0])), right(start))).toBeGreaterThan(0.09);
    expect(dot(forward(applyLook(start, [0, 0.1, 0])), up(start))).toBeGreaterThan(0.09);
    expect(dot(up(applyLook(start, [0, 0, 0.1])), right(start))).toBeGreaterThan(0.09);
  });
});

describe("walking controls", () => {
  const rho = 2;
  const pose = (): WallPose => ({ u: [0, 0.6, 0.8], t: [1, 0, 0], h: 0 });

  it("W walks forward and D walks right, as seen in the body frame", () => {
    const f0 = wallFrame(pose(), rho);
    const a = pose();
    walk(a, 0.01, 0, rho);
    expect(dot(moved(f0, wallFrame(a, rho)), forward(f0))).toBeGreaterThan(0.99);
    const b = pose();
    walk(b, 0, 0.01, rho);
    expect(dot(moved(f0, wallFrame(b, rho)), right(f0))).toBeGreaterThan(0.99);
  });

  it("mouse right turns the walker to its right", () => {
    const f0 = wallFrame(pose(), rho);
    const a = pose();
    turn(a, 0.1);
    expect(dot(forward(wallFrame(a, rho)), right(f0))).toBeGreaterThan(0.09);
  });
});
