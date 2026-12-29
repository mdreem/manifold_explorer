import { BALL, type Noise, levels, potential } from "../../noise/field";
import type { Vec3 } from "../../shell/motion";

/**
 * The potential at one height as a landscape: the deeper gravity is at a place, the lower its ground. Seen from behind
 * you, so that left and right are as in the view.
 */

/** Half the side of the square of ground, and its cells along each side. */
const HALF = BALL + 1.2;
const CELLS = 60;
/** Every so many cells there is a line. */
const LINES = 4;
/** Where the onlooker is: how far from the middle, and how high up (rad). */
const AWAY = 36;
const TILT = 0.7;
/** Room for so high a hill at the far edge. */
const HILLS = 1.5;
/** Height of the ground for a typical bump of the strongest noise, 0.1. */
const TALLEST = 1.35;

/**
 * How high the ground is for a potential of 1. Weak noise is raised more than strong noise, or one would see nothing
 * of it. Within one picture all heights are in proportion.
 */
export const relief = (strength: number): number =>
  strength > 0 ? (TALLEST * (strength / 0.1) ** 0.35) / strength : 0;

/** A place on the picture, and its distance from the onlooker. */
export interface Spot {
  readonly x: number;
  readonly y: number;
  readonly far: number;
}

/** The part of the map that it fills, in pixels. */
interface Frame {
  readonly width: number;
  readonly top: number;
  readonly bottom: number;
}

/** What there is to see: the noise at a height z, for someone who looks in direction `ahead`, a unit vector. */
export interface Sight extends Frame {
  readonly noise: Noise;
  readonly z: number;
  readonly ahead: readonly [number, number];
}

/** From places (x, y) and heights to the picture, for someone looking in direction `ahead`, a unit vector. */
export function camera(
  ahead: readonly [number, number],
  { width, top, bottom }: Frame,
): (x: number, y: number, h: number) => Spot {
  const [cos, sin] = [Math.cos(TILT), Math.sin(TILT)];
  // On a screen at distance 1, before it is fitted to the picture. The disc fills its width or its height, with
  // room for the hills at the far edge.
  const seen = (right: number, on: number, h: number): Spot => {
    const far = AWAY + on * cos - h * sin;
    return { x: right / far, y: -(on * sin + h * cos) / far, far };
  };
  const [front, back] = [seen(0, -HALF, 0).y, seen(0, HALF, HILLS).y];
  const zoom = Math.min(
    (width * 0.45) / seen(HALF, -HALF / 3, 0).x,
    (bottom - top - 12) / (front - back),
  );
  const middle = (top + bottom) / 2 - (zoom * (front + back)) / 2;
  return (x, y, h) => {
    const spot = seen(x * ahead[1] - y * ahead[0], x * ahead[0] + y * ahead[1], h);
    return { x: width / 2 + zoom * spot.x, y: middle + zoom * spot.y, far: spot.far };
  };
}

export class Landscape {
  /** Heights of the corners in units of the strength, by row. Outside the ball they are 0. */
  private values = new Float32Array((CELLS + 1) ** 2);
  private made = "";
  /** The lowest and the highest potential, in units of the strength. */
  private range: readonly [number, number] = [0, 0];

  /** The potential of the deepest dip and the highest bump at this height. */
  extremes(noise: Noise, z: number): readonly [number, number] {
    this.measure(noise, z);
    return [this.range[0] * noise.strength, this.range[1] * noise.strength];
  }

  private measure({ strength, size, fine, pattern }: Noise, z: number): void {
    const key = [size, fine, pattern, strength > 0, z.toFixed(2)].join();
    if (key === this.made) return;
    this.made = key;
    const all = levels({ size, fine, pattern, strength: strength > 0 ? 1 : 0 });
    let [low, high] = [0, 0];
    for (let j = 0; j <= CELLS; j++)
      for (let i = 0; i <= CELLS; i++) {
        const [x, y] = [i, j].map((n) => HALF * ((2 * n) / CELLS - 1));
        const { value } = potential(all, [x, y, z]);
        this.values[j * (CELLS + 1) + i] = value;
        low = Math.min(low, value);
        high = Math.max(high, value);
      }
    this.range = [low, high];
  }

  /** The potential over a place, between the corners of its cell, in units of the strength. */
  private over(x: number, y: number): number {
    const [u, v] = [x, y].map((c) =>
      Math.min(Math.max(((c / HALF + 1) * CELLS) / 2, 0), CELLS - 1e-6),
    );
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [s, t] = [u - i, v - j];
    const at = j * (CELLS + 1) + i;
    const { values } = this;
    return (
      (1 - t) * ((1 - s) * values[at] + s * values[at + 1]) +
      t * ((1 - s) * values[at + CELLS + 1] + s * values[at + CELLS + 2])
    );
  }

  /** How to draw on the ground: the spot of a place on it, or undefined off the disc. */
  ground({ noise, z, ahead, ...frame }: Sight): (p: Vec3) => Spot | undefined {
    this.measure(noise, z);
    const to = camera(ahead, frame);
    const tall = relief(noise.strength) * noise.strength;
    return ([x, y]) =>
      x * x + y * y > HALF * HALF ? undefined : to(x, y, tall * this.over(x, y) + 0.06);
  }

  /**
   * The picture of the ground, `sharp` times as many pixels each way as the frame. Filled by hand, triangle by
   * triangle: a canvas takes ten times as long for so many small shapes, and this is drawn again while you turn.
   */
  paint({ noise, z, ahead, ...frame }: Sight, sharp: number): Pixels {
    this.measure(noise, z);
    const to = camera(ahead, frame);
    const { values } = this;
    const tall = relief(noise.strength) * noise.strength;
    const width = Math.round(frame.width * sharp);
    const height = Math.round(frame.bottom * sharp);
    const data = new Uint8ClampedArray(4 * width * height);
    const nearest = new Float32Array(width * height).fill(Infinity);

    // The light comes from the left, a little from behind the onlooker.
    const light = [-0.6 * ahead[1] - 0.3 * ahead[0], 0.6 * ahead[0] - 0.3 * ahead[1]];
    const cell = place(1) - place(0);
    const corners: Corner[] = [];
    for (let j = 0; j < SIDE; j++)
      for (let i = 0; i < SIDE; i++) {
        const value = (a: number, b: number) =>
          values[Math.min(Math.max(b, 0), CELLS) * SIDE + Math.min(Math.max(a, 0), CELLS)];
        const v = value(i, j);
        const slopeX = (tall * (value(i + 1, j) - value(i - 1, j))) / 2 / cell;
        const slopeY = (tall * (value(i, j + 1) - value(i, j - 1))) / 2 / cell;
        // Corners outside the disc go to its edge.
        const [x, y] = [place(i), place(j)];
        const inside = Math.min(1, HALF / Math.hypot(x, y));
        const spot = to(inside * x, inside * y, tall * v);
        corners.push({
          ...{ x: sharp * spot.x, y: sharp * spot.y, far: spot.far, i, j },
          colour: shade(v, slopeX, slopeY, light),
        });
      }
    // Half the width of a line, in cells.
    const [a, b] = [to(0, 0, 0), to(cell * ahead[1], -cell * ahead[0], 0)];
    const line = 0.7 / (sharp * (b.x - a.x));
    const into = { width, height, data, nearest, line };
    for (let j = 0; j < CELLS; j++)
      for (let i = 0; i < CELLS; i++) {
        if (Math.hypot(place(i + 0.5), place(j + 0.5)) > HALF + cell) continue;
        const at = j * SIDE + i;
        const [p, q, r, s] = [at, at + 1, at + SIDE + 1, at + SIDE].map((n) => corners[n]);
        fill(into, p, q, r);
        fill(into, p, r, s);
      }
    return { width, height, data };
  }
}

/** Corner points along each side. */
const SIDE = CELLS + 1;
const place = (n: number): number => HALF * ((2 * n) / CELLS - 1);

export interface Pixels {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray<ArrayBuffer>;
}

interface Corner extends Spot {
  readonly i: number;
  readonly j: number;
  readonly colour: readonly number[];
}

/** The ground's colour for a potential in units of the strength: blue below, orange above, grey between. */
function shade(value: number, slopeX: number, slopeY: number, [lx, ly]: readonly number[]) {
  const steep = Math.sqrt(1 + slopeX * slopeX + slopeY * slopeY);
  const lit = (0.75 - lx * slopeX - ly * slopeY) / steep;
  const bright = 0.35 + 0.75 * Math.min(Math.max(lit, 0), 1.3);
  const strong = Math.min(Math.abs(value) / 1.8, 1);
  const full = value < 0 ? [70, 125, 255] : [226, 112, 58];
  return [92, 98, 116].map((grey, n) => bright * (grey + strong * (full[n] - grey)));
}

/** Fills a triangle where nothing nearer is, with its corners' colours mixed, and the lines on the ground. */
function fill(
  into: Pixels & { readonly nearest: Float32Array; readonly line: number },
  a: Corner,
  b: Corner,
  c: Corner,
): void {
  const { width, height, data, nearest, line } = into;
  const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
  if (area === 0) return;
  const [left, right] = [Math.min(a.x, b.x, c.x), Math.max(a.x, b.x, c.x)];
  const [top, bottom] = [Math.min(a.y, b.y, c.y), Math.max(a.y, b.y, c.y)];
  // Shares of b and c, and how they change to the right.
  const [stepB, stepC] = [(c.y - a.y) / area, (a.y - b.y) / area];
  for (let y = Math.max(Math.ceil(top), 0); y <= Math.min(bottom, height - 1); y++)
    for (let x = Math.max(Math.ceil(left), 0); x <= Math.min(right, width - 1); x++) {
      const v = (x - a.x) * stepB - ((y - a.y) * (c.x - a.x)) / area;
      const w = (x - a.x) * stepC + ((y - a.y) * (b.x - a.x)) / area;
      const u = 1 - v - w;
      if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
      const far = u * a.far + v * b.far + w * c.far;
      const at = y * width + x;
      if (far >= nearest[at]) continue;
      nearest[at] = far;
      const i = (u * a.i + v * b.i + w * c.i) / LINES;
      const j = (u * a.j + v * b.j + w * c.j) / LINES;
      const off = Math.min(Math.abs(i - Math.round(i)), Math.abs(j - Math.round(j))) * LINES;
      const glow = off < line ? 20 : 0;
      for (let n = 0; n < 3; n++)
        data[4 * at + n] = u * a.colour[n] + v * b.colour[n] + w * c.colour[n] + glow;
      data[4 * at + 3] = 255;
    }
}
