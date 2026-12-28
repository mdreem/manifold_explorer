import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type PersonInfo, parsePerson } from "./people";
import { joinTraced, tracedPerson } from "./traced";

const FOLDER = "public/people/";
const infos = JSON.parse(readFileSync(`${FOLDER}people.json`, "utf8")) as PersonInfo[];
const read = (info: PersonInfo) =>
  parsePerson(info, new Uint8Array(readFileSync(`${FOLDER}${info.id}.bin`)).buffer);
const player = infos.find((i) => i.player)!;
const other = infos.find((i) => i.id === "female-adult-14")!;

describe("a person for ray tracers", () => {
  const { words } = tracedPerson(other, read(other), 1, read(player));
  const floats = new Float32Array(words.buffer);
  const [triangles, vertices, boxes, perFrame, boxesPerFrame, walk, idle] = words;

  it("has all frames of both clips, the standing one lent by the avatar", () => {
    expect(walk).toBe(other.frames);
    expect(idle).toBe(player.player!.idleFrames);
    expect(boxes - vertices).toBe((walk + idle) * perFrame * 8);
    expect(words.length - boxes).toBe((walk + idle) * boxesPerFrame * 8);
  });

  it.each([0, 20, walk + 5])(
    "frame %i: every triangle is in one leaf, and inside its boxes",
    (pose) => {
      const seen = new Set<number>();
      const visit = (box: number, low: number[], high: number[]): void => {
        const at = boxes + (pose * boxesPerFrame + box) * 8;
        const own = [[...floats.subarray(at, at + 3)], [...floats.subarray(at + 4, at + 7)]];
        for (let a = 0; a < 3; a++) {
          expect(own[0][a]).toBeGreaterThanOrEqual(low[a]);
          expect(own[1][a]).toBeLessThanOrEqual(high[a]);
        }
        const [link, count] = [words[at + 3], words[at + 7]];
        if (count === 0) {
          visit(box + 1, own[0], own[1]);
          visit(link, own[0], own[1]);
          return;
        }
        for (let t = link; t < link + count; t++) {
          expect(seen.has(t)).toBe(false);
          seen.add(t);
          for (const corner of words.subarray(triangles + 4 * t, triangles + 4 * t + 3)) {
            const v = vertices + (pose * perFrame + corner) * 8;
            for (let a = 0; a < 3; a++) {
              expect(floats[v + a]).toBeGreaterThanOrEqual(own[0][a]);
              expect(floats[v + a]).toBeLessThanOrEqual(own[1][a]);
            }
          }
        }
      };
      visit(0, [-1.2, -0.2, -1.2], [1.2, 2.1, 1.2]);
      expect(seen.size).toBe((vertices - triangles) / 4);
    },
  );

  it("starts each person at a whole vec4 for the shader", () => {
    const { starts } = joinTraced([{ words }, { words }]);
    expect(starts[1]).toBe(words.length);
    for (const s of starts) expect(s % 4).toBe(0);
  });
});
