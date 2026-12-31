import type { TexturedMeshData } from "../render/curved/textured-mesh";
import { Draft } from "./draft";

/**
 * Clocks in the street, for the twins' trip. They shine by themselves, like an arc lamp behind a
 * grey glass, so that they can be read however far their light is shifted.
 */

/** Temperature of their light (K). */
export const CLOCK_KELVIN = 6000;
/** How bright the figures are at rest, where a white wall in the sun is 1. */
export const CLOCK_POWER = 7;

/** A board with figures on both faces, which look towards +z and −z. */
export interface Board {
  /** Middle of the board above the ground (m). */
  readonly y: number;
  /** Height of the figures (m). */
  readonly size: number;
}

export const HOME_CLOCK: Board = { y: 4, size: 1.1 };
export const STREET_CLOCK: Board = { y: 3.3, size: 0.75 };
export const ROOF_CLOCK: Board = { y: 2.05, size: 0.55 };

const THICK = 0.12;
/** How far the figures are from the middle of the board (m). */
export const FACE = THICK / 2 + 0.02;

/** A bar of a figure: its middle and its size, with figures of height 1 round the origin. */
export type Stroke = readonly [x: number, y: number, width: number, height: number];

const BAR = 0.12;
const WIDE = 0.52;
/** Middles of the tens, the ones, the dot and the tenths. */
const PLACES = [-0.79, -0.09, 0.35, 0.79] as const;
/** The bars of a pocket calculator: top, upper right, lower right, bottom, lower left, upper left, middle. */
const BARS: readonly Stroke[] = [
  [0, 0.5 - BAR / 2, WIDE, BAR],
  [(WIDE - BAR) / 2, 0.25, BAR, 0.5],
  [(WIDE - BAR) / 2, -0.25, BAR, 0.5],
  [0, BAR / 2 - 0.5, WIDE, BAR],
  [(BAR - WIDE) / 2, -0.25, BAR, 0.5],
  [(BAR - WIDE) / 2, 0.25, BAR, 0.5],
  [0, 0, WIDE, BAR],
];
const LIT = [
  "012345",
  "12",
  "01643",
  "01623",
  "5612",
  "05623",
  "054326",
  "012",
  "0123456",
  "012356",
];

/** What a clock shows: full tenths of a second, from 0 to 99.9. */
export const clockText = (seconds: number): string =>
  (Math.floor(10 * Math.min(99.9, Math.max(0, seconds)) + 1e-6) / 10).toFixed(1);

/** The bars that are lit to show a time. */
export function strokesOf(seconds: number): Stroke[] {
  const text = clockText(seconds).padStart(4);
  return [...text].flatMap((sign, i): Stroke[] => {
    if (sign === " ") return [];
    if (sign === ".") return [[PLACES[i], BAR / 2 - 0.5, BAR, BAR]];
    return [...LIT[Number(sign)]].map((bar) => {
      const [x, y, w, h] = BARS[Number(bar)];
      return [PLACES[i] + x, y, w, h];
    });
  });
}

const levels = (make: (d: Draft) => void): TexturedMeshData[] =>
  [0.5, 2].map((cell) => {
    const d = new Draft(cell, cell < 1);
    make(d);
    return d.build();
  });

function board(d: Draft, { y, size }: Board): void {
  const [w, h] = [2.5 * size, 1.45 * size];
  d.block([0, y - h / 2, 0], [w, h, THICK], "iron", { shade: 0.16 });
}

/** The clock at home, on two legs. */
export const homeClockMeshes = (): TexturedMeshData[] =>
  levels((d) => {
    board(d, HOME_CLOCK);
    for (const side of [-1, 1])
      d.block([side * (1.25 * HOME_CLOCK.size + 0.06), 0, 0], [0.12, 4.8, 0.16], "iron");
  });

/** A clock beside the street. */
export const streetClockMeshes = (): TexturedMeshData[] =>
  levels((d) => {
    board(d, STREET_CLOCK);
    d.block([0, 0, 0], [0.1, STREET_CLOCK.y - 0.72 * STREET_CLOCK.size, 0.1], "iron");
  });

/** The clock on the roof of the traveller's car, standing where the car stands. */
export const roofClockMeshes = (): TexturedMeshData[] =>
  levels((d) => {
    board(d, ROOF_CLOCK);
    for (const side of [-0.4, 0.4]) d.block([side, 1.45, 0], [0.05, 0.25, 0.05], "iron");
  });
