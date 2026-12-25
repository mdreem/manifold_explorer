import {
  type P3,
  type TexturedMeshData,
  TexturedMeshBuilder,
  add,
  cross,
  mix,
  norm,
  unit,
} from "../render/curved/textured-mesh";
import { type CityLayer, cityLayer, metresOf } from "./layers";

export const UP: P3 = [0, 1, 0];
export const scaled = (a: P3, s: number): P3 => [a[0] * s, a[1] * s, a[2] * s];

export interface Finish {
  /** Part of the picture (x0, y0, x1, y1), or metres when left out. */
  readonly uv?: readonly [number, number, number, number];
  /** With metres: where in the pattern this piece starts, so that neighbours fit together. */
  readonly from?: readonly [number, number];
  readonly shade?: number | ((p: P3) => number);
  /** How much of the thing's own colour it takes on (0–1). */
  readonly tint?: number;
}

/**
 * Draws city things out of flat pieces cut into cells. To a fast observer straight edges look
 * bent, and only corners of triangles are put where they are seen, so nothing may be cut more
 * coarsely than `cell` (m). Two pieces that share a whole edge cut it in the same places.
 */
export class Draft {
  readonly b = new TexturedMeshBuilder();

  constructor(
    readonly cell: number,
    /** Window reveals, sills, railings and other small parts. */
    readonly relief: boolean,
  ) {}

  /** The four-sided piece a, b, c, d, anticlockwise as seen from the front. */
  quad(a: P3, b: P3, c: P3, d: P3, name: CityLayer, finish: Finish = {}): void {
    const width = Math.max(norm(add(b, a, -1)), norm(add(c, d, -1)));
    const height = Math.max(norm(add(d, a, -1)), norm(add(c, b, -1)));
    if (width < 1e-6 || height < 1e-6) return;
    const n = unit(cross(add(c, a, -1), add(d, b, -1)));
    const [nu, nv] = [width, height].map((l) => Math.max(1, Math.ceil(l / this.cell - 1e-6)));
    const { uv, from = [0, 0], shade = 1, tint = 0 } = finish;
    const size = metresOf(name);
    const layer = cityLayer(name);
    const first: number[] = [];
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const [s, t] = [i / nu, j / nv];
        const p = mix(mix(a, b, s), mix(d, c, s), t);
        const [x, y] = uv
          ? [uv[0] + s * (uv[2] - uv[0]), uv[3] + t * (uv[1] - uv[3])]
          : [(from[0] + s * width) / size, -(from[1] + t * height) / size];
        const light = typeof shade === "number" ? shade : shade(p);
        first.push(this.b.vertex(p, n, x, y, { layer, shade: light, tint }));
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const k = j * (nu + 1) + i;
        this.b.triangle(first[k], first[k + 1], first[k + nu + 2]);
        this.b.triangle(first[k], first[k + nu + 2], first[k + nu + 1]);
      }
  }

  /** A rectangle: a corner and two sides, seen from where u × v points. */
  rect(o: P3, u: P3, v: P3, name: CityLayer, finish?: Finish): void {
    this.quad(o, add(o, u), add(add(o, u), v), add(o, v), name, finish);
  }

  /**
   * A box from its lower corner and three sides, where u × v points along w. Its back (towards
   * −w) is left out unless asked for: most boxes stand against a wall.
   */
  box(o: P3, u: P3, v: P3, w: P3, name: CityLayer, finish: Finish = {}, back = false): void {
    const s = typeof finish.shade === "number" ? finish.shade : 1;
    const lit = (k: number): Finish => ({ ...finish, shade: s * k });
    this.rect(add(o, w), u, v, name, lit(1));
    this.rect(add(add(o, u), w), scaled(w, -1), v, name, lit(0.92));
    this.rect(o, w, v, name, lit(0.92));
    this.rect(add(add(o, v), w), u, scaled(w, -1), name, lit(1));
    this.rect(o, u, w, name, lit(0.6));
    if (back) this.rect(add(o, u), scaled(u, -1), v, name, lit(1));
  }

  /** An upright box round (x, z), standing at height y. */
  block([x, y, z]: P3, [w, h, d]: P3, name: CityLayer, finish?: Finish): void {
    this.box([x - w / 2, y, z - d / 2], [w, 0, 0], [0, h, 0], [0, 0, d], name, finish, true);
  }

  /** An upright round post or ball, given by its radius at some heights. */
  turned(
    [x, z]: readonly [number, number],
    profile: readonly (readonly [number, number])[],
    sides: number,
    name: CityLayer,
    finish: Finish = {},
  ): void {
    const layer = cityLayer(name);
    const shade = typeof finish.shade === "number" ? finish.shade : 1;
    const rings = profile.map(([y, r], j) => {
      const [y0, r0] = profile[Math.max(0, j - 1)];
      const [y1, r1] = profile[Math.min(profile.length - 1, j + 1)];
      return Array.from({ length: sides + 1 }, (_, i) => {
        const a = (2 * Math.PI * i) / sides;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        const n = unit([c * (y1 - y0), r0 - r1, s * (y1 - y0)]);
        return this.b.vertex([x + r * c, y, z + r * s], n, (i / sides) * 2, y, {
          layer,
          shade,
          tint: finish.tint,
        });
      });
    });
    for (let j = 0; j + 1 < rings.length; j++)
      for (let i = 0; i < sides; i++) {
        this.b.triangle(rings[j][i], rings[j + 1][i], rings[j + 1][i + 1]);
        this.b.triangle(rings[j][i], rings[j + 1][i + 1], rings[j][i + 1]);
      }
  }

  layer(name: CityLayer): number {
    return cityLayer(name);
  }

  build(): TexturedMeshData {
    return this.b.build();
  }
}
