import type { P3, TexturedMeshData } from "../render/curved/textured-mesh";
import { Draft } from "./draft";

/** Things on the pavement, standing on the origin. */

const levels = (make: (d: Draft, sides: number) => void): TexturedMeshData[] =>
  [
    { cell: 0.8, sides: 12 },
    { cell: 3, sides: 5 },
  ].map(({ cell, sides }) => {
    const d = new Draft(cell, sides > 6);
    make(d, sides);
    return d.build();
  });

/** A post from y0 to y1 in rings close enough to bend. */
const post = (d: Draft, y0: number, y1: number, r0: number, r1: number, sides: number): void => {
  const n = Math.max(1, Math.ceil((y1 - y0) / d.cell));
  d.turned(
    [0, 0],
    Array.from({ length: n + 1 }, (_, i) => [y0 + ((y1 - y0) * i) / n, r0 + ((r1 - r0) * i) / n]),
    sides,
    "iron",
  );
};

/** A street lamp whose arm reaches over the street, towards +z. */
export const lampMeshes = (): TexturedMeshData[] =>
  levels((d, sides) => {
    d.turned(
      [0, 0],
      [
        [0, 0.17],
        [0.5, 0.15],
        [0.62, 0.09],
      ],
      sides,
      "iron",
    );
    post(d, 0.62, 6.4, 0.075, 0.05, sides);
    d.block([0, 6.35, 0.75], [0.07, 0.07, 1.6], "iron");
    d.block([0, 6.24, 1.45], [0.3, 0.14, 0.75], "iron");
    d.rect([-0.12, 6.236, 1.1], [0.24, 0, 0], [0, 0, 0.66], "enamel");
  });

/** Heights of a signal's three lamps (m), red on top, and how far they stand out to +z. */
export const SIGNAL = { heights: [3.25, 2.95, 2.65], out: 0.23, radius: 0.105 } as const;

/** A traffic signal that faces +z; its lamps are drawn apart, since they shine. */
export const signalMeshes = (): TexturedMeshData[] =>
  levels((d, sides) => {
    post(d, 0, 3.5, 0.07, 0.06, sides);
    d.block([0, 2.48, 0.14], [0.34, 0.95, 0.16], "iron", { shade: 0.6 });
    if (d.relief)
      for (const y of SIGNAL.heights)
        d.block([0, y + SIGNAL.radius, 0.29], [0.26, 0.02, 0.16], "iron", { shade: 0.6 });
  });

export const benchMeshes = (): TexturedMeshData[] =>
  levels((d) => {
    for (const z of [-0.16, 0, 0.16]) d.block([0, 0.43, z], [1.8, 0.04, 0.12], "entrance");
    for (const y of [0.6, 0.76]) d.block([0, y, -0.27], [1.8, 0.11, 0.035], "entrance");
    for (const x of [-0.75, 0.75]) {
      d.block([x, 0, 0], [0.06, 0.43, 0.42], "iron");
      d.block([x, 0.43, -0.24], [0.06, 0.45, 0.04], "iron");
    }
  });

export const binMeshes = (): TexturedMeshData[] =>
  levels((d, sides) => {
    d.turned(
      [0, 0],
      [
        [0, 0.2],
        [0.1, 0.23],
        [0.8, 0.25],
        [0.86, 0.27],
        [0.92, 0.2],
        [0.95, 0],
      ],
      sides,
      "entrance",
      { shade: 0.9 },
    );
  });

/** A fountain with an obelisk, for the middle of a park. */
export const fountainMeshes = (): TexturedMeshData[] =>
  levels((d, sides) => {
    const n = 3 * sides;
    d.turned(
      [0, 0],
      [
        [0, 2.7],
        [0.55, 2.7],
        [0.6, 2.8],
        [0.65, 2.7],
        [0.65, 2.45],
        [0.45, 2.4],
      ],
      n,
      "ashlar",
    );
    const water: [number, number][] = [2.42, 1.8, 1.2, 0.6, 0].map((r) => [0.48, r]);
    d.turned([0, 0], water, n, "darkGlass");
    d.block([0, 0, 0], [1.5, 1.3, 1.5], "ashlar");
    const column: [P3, P3][] = Array.from({ length: 6 }, (_, i) => {
      const w = 0.45 - 0.035 * i;
      return [
        [w, 1.3 + i, w],
        [w - 0.035, 2.3 + i, w - 0.035],
      ];
    });
    for (const [[a, y0], [b, y1]] of column)
      for (let k = 0; k < 4; k++) {
        const turn = (x: number, y: number, z: number): P3 =>
          k === 0 ? [x, y, z] : k === 1 ? [z, y, -x] : k === 2 ? [-x, y, -z] : [-z, y, x];
        d.quad(turn(-a, y0, a), turn(a, y0, a), turn(b, y1, b), turn(-b, y1, b), "ashlar");
        if (y1 > 7)
          d.quad(
            turn(-b, y1, b),
            turn(b, y1, b),
            turn(0, y1 + 0.6, 0),
            turn(0, y1 + 0.6, 0),
            "ashlar",
          );
      }
  });
