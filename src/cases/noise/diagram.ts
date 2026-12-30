import { BALL, levels, potential } from "../../noise/field";
import { type Ray, stepLength, trace, unit } from "../../noise/geometry";
import { acrossPicture, fromCamera } from "../../math/picture";
import { legend, lookArrow, title, viewFan } from "../../render/diagram";
import type { DiagramContext } from "../../shell/case";
import type { Vec3 } from "../../shell/motion";
import { SIZE, cameraFrame, noiseOf, rayTowards, viewAngle } from "./scene";
import { Landscape, type Sight } from "./landscape";
import type { NoiseSim } from "./sim";

const RAY = "rgba(225,228,235,0.5)";
const SUN = "rgba(255,214,120,0.4)";
const HITS = "#6fd08c";
const YOU = "#ff7a50";
const DEEP = "#5f91ff";
const HIGH = "#d0683c";
const RAYS = 31;
const BEAMS = 57;
/** The landscape is drawn with at most so many pixels across while it changes, and so many per pixel of the map after. */
const DRAFT = 440;
const SHARP = 2;
/** It has to stay the same for so many drawings, a tenth of a second, to be drawn sharp. */
const STILL = 3;
/** Points along each side of the picture of the noise. */
const DOTS = 110;

/** The way of a ray, from where it is known to begin. */
interface Way {
  readonly points: readonly Vec3[];
  readonly colour: string;
}

/** Directions across the picture, as level as they can be. */
const across = ({ k, axes }: NoiseSim, aspect: number): Vec3[] =>
  acrossPicture(axes, [0, 0, 1], { fovY: viewAngle(k), aspect }, RAYS).map((d) =>
    fromCamera(axes, d),
  );

/** The rays that reach you, or sunlight on its way to the wall from y = `from`. Straight ends are so long: `reach`. */
function light(sim: NoiseSim, aspect: number, from: number, reach: number): Way[] {
  const { k, at, axes } = sim;
  const wall = k.behind === "wall";
  const noise = noiseOf(k);
  const all = levels(noise);
  const step = stepLength(noise, 0.12);
  const follow = (ray: Ray, colour: string): Way => {
    const { end, out, path } = trace(all, ray, step, { maxSteps: 600, keepPath: true });
    let on = reach;
    if (wall && end.way[1] > 0) on = (k.distance - end.at[1]) / end.way[1];
    // The planet ends a ray that hits it.
    const to = [end.at[0], end.at[1] - k.distance, end.at[2]];
    const b = to.reduce((sum, x, i) => sum + x * end.way[i], 0);
    const d = b * b - to.reduce((sum, x) => sum + x * x, 0) + SIZE.planet ** 2;
    const hits = k.behind === "planet" && out && d > 0 && b < 0;
    if (hits) on = -b - Math.sqrt(d);
    const last = end.at.map((x, i) => x + on * end.way[i]) as Vec3;
    return { points: out ? [...path!, last] : path!, colour: hits ? HITS : colour };
  };
  if (wall)
    return Array.from({ length: BEAMS }, (_, i) => {
      const x = SIZE.wall * ((2 * i) / (BEAMS - 1) - 1);
      return follow({ at: [x, from, Math.max(-BALL, Math.min(at[2], BALL))], way: [0, 1, 0] }, SUN);
    });
  const frame = cameraFrame(sim);
  return across(sim, aspect).map((d) => follow({ at, way: unit(rayTowards(axes, frame, d)) }, RAY));
}

/** The same way with a point at least every half unit, near the ball. */
function* dense(points: readonly Vec3[]): Generator<Vec3> {
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b] = [points[i], points[i + 1]];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (length < 0.5) {
      yield a;
      continue;
    }
    // Only the part that can be over the ground.
    const middle = -a.reduce((sum, x, c) => sum + (x * (b[c] - a[c])) / length, 0);
    const most = 1.3 * BALL;
    for (let s = Math.max(0, middle - most); s < Math.min(length, middle + most); s += 0.5)
      yield a.map((x, c) => x + (s / length) * (b[c] - x)) as Vec3;
  }
  yield points[points.length - 1];
}

/** Φ as what it does to clocks there: 0.012 as "+1.2 %". */
export function clocks(value: number): string {
  const percent = 100 * Math.expm1(value);
  if (percent === 0) return "0 %";
  const size = Math.abs(percent);
  const digits = Math.max(0, 1 - Math.floor(Math.log10(size)));
  return `${percent < 0 ? "−" : "+"}${size.toFixed(digits)} %`;
}

/**
 * The map: the noise at your height as a landscape, or from above, and the light that reaches you, or, with the wall, sunlight on its
 * way there. Rays also bend up and down, out of the map. It shows them from above.
 */
export class NoiseMap {
  private picture?: HTMLCanvasElement;
  private shown = "";
  private ground?: HTMLCanvasElement;
  private painted = "";
  /** For how many drawings it has been the same. */
  private same = 0;
  private readonly landscape = new Landscape();
  /** Where you look, on the level. Kept while you look straight up or down. */
  private ahead: [number, number] = [0, 1];

  /** Paints the potential at a height z. Its colours are relative to the strength. */
  private paint(sim: NoiseSim, z: number): HTMLCanvasElement {
    const noise = noiseOf(sim.k);
    const key = [noise.size, noise.fine, noise.pattern, noise.strength > 0, z.toFixed(2)].join();
    const picture = (this.picture ??= document.createElement("canvas"));
    if (key === this.shown) return picture;
    this.shown = key;
    picture.width = picture.height = DOTS;
    const ctx = picture.getContext("2d")!;
    const image = ctx.createImageData(DOTS, DOTS);
    const all = levels({ ...noise, strength: noise.strength > 0 ? 1 : 0 });
    for (let j = 0; j < DOTS; j++)
      for (let i = 0; i < DOTS; i++) {
        const [y, x] = [i, j].map((n) => (2 * (n + 0.5) * BALL) / DOTS - BALL);
        const { value } = potential(all, [x, y, z]);
        const [r, g, b] = value < 0 ? [95, 145, 255] : [208, 104, 60];
        const strong = Math.min(Math.abs(value) / 2, 1);
        image.data.set([r, g, b, 190 * strong], 4 * (j * DOTS + i));
      }
    ctx.putImageData(image, 0, 0);
    return picture;
  }

  draw(d: DiagramContext, sim: NoiseSim): void {
    if (sim.k.mapAs === "landscape") this.drawLandscape(d, sim);
    else this.drawFlat(d, sim);
  }

  /** The ground, painted again only when it looks different: roughly at first, and sharp once it stays. */
  private paintGround(sight: Sight): HTMLCanvasElement {
    const ground = (this.ground ??= document.createElement("canvas"));
    const { noise, z, ahead, width, bottom } = sight;
    const parts = [...Object.values(noise), z.toFixed(2), ...ahead.map((x) => x.toFixed(3))];
    const key = [...parts, width, bottom].join();
    this.same = key === this.painted ? this.same + 1 : 0;
    this.painted = key;
    if (this.same !== 0 && this.same !== STILL) return ground;
    const sharp = this.same ? SHARP : Math.min(1, DRAFT / width);
    const { width: w, height: h, data } = this.landscape.paint(sight, sharp);
    ground.width = w;
    ground.height = h;
    ground.getContext("2d")!.putImageData(new ImageData(data, w, h), 0, 0);
    return ground;
  }

  private drawLandscape({ ctx, width, height, aspect }: DiagramContext, sim: NoiseSim): void {
    const { k, at, axes } = sim;
    const noise = noiseOf(k);
    const [x, y] = [-axes[2][0], -axes[2][1]];
    const level = Math.hypot(x, y);
    if (level > 0.05) this.ahead = [x / level, y / level];
    const sight: Sight = {
      ...{ noise, z: at[2], ahead: this.ahead },
      ...{ width, top: 22, bottom: height - 50 },
    };
    title(ctx, "Depth of gravity at your height, seen from behind you");
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, sight.top, width, sight.bottom - sight.top);
    ctx.clip();
    ctx.drawImage(this.paintGround(sight), 0, 0, width, sight.bottom);
    const on = this.landscape.ground(sight);
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.8;
    for (const { points, colour } of light(sim, aspect, -SIZE.wall, 4 * BALL)) {
      ctx.strokeStyle = colour;
      ctx.beginPath();
      let pen = false;
      for (const p of dense(points)) {
        const spot = on(p);
        if (spot && pen) ctx.lineTo(spot.x, spot.y);
        else if (spot) ctx.moveTo(spot.x, spot.y);
        pen = spot !== undefined;
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // Further out than the ground you are at its edge.
    const out = Math.max(Math.hypot(at[0], at[1]) / (BALL + 1), 1);
    const you = on([at[0] / out, at[1] / out, 0])!;
    ctx.fillStyle = YOU;
    ctx.beginPath();
    ctx.arc(you.x, you.y, 4, 0, 2 * Math.PI);
    ctx.fill();
    ctx.restore();

    const [low, high] = this.landscape.extremes(noise, at[2]);
    legend(ctx, 10, height - 32, [
      [YOU, out > 1 ? "you, further out" : "you"],
      ...(k.behind === "planet" ? ([[HITS, "light of the Earth"]] as [string, string][]) : []),
      ...(k.behind === "wall" ? ([[SUN, "sunlight"]] as [string, string][]) : []),
    ]);
    legend(ctx, width / 2 - 14, height - 32, [
      [DEEP, `dip: clocks up to ${clocks(low)}`],
      [HIGH, `bump: up to ${clocks(high)}`],
    ]);
  }

  private drawFlat({ ctx, width, height, aspect }: DiagramContext, sim: NoiseSim): void {
    const { k, at } = sim;
    const wall = k.behind === "wall";
    const top = 24;
    const bottom = height - 50;
    // From the ship, or the sun's side, on the left to what is behind the ball on the right.
    const near = Math.min(at[1], -BALL) - 2;
    const far = Math.max(at[1], k.behind === "sky" ? BALL + 6 : k.distance + 5) + 1;
    const half = Math.max(BALL + 1, Math.abs(at[0]) + 2, wall ? SIZE.wall + 1 : 0);
    const scale = Math.min(width / (far - near), (bottom - top) / 2 / half);
    const middle = (near + far) / 2;
    const place = ([x, y]: readonly number[]): [number, number] => [
      width / 2 + scale * (y - middle),
      (top + bottom) / 2 + scale * x,
    ];

    title(
      ctx,
      wall ? "Sunlight on its way to the wall, from above" : "Light that reaches you, from above",
    );
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, top, width, bottom - top);
    ctx.clip();

    const picture = this.paint(sim, at[2]);
    const [left, high] = place([-BALL, -BALL]);
    ctx.drawImage(picture, left, high, 2 * BALL * scale, 2 * BALL * scale);
    ctx.strokeStyle = "rgba(200,208,224,0.35)";
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.arc(...place([0, 0]), BALL * scale, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.lineWidth = 1;
    for (const { points, colour } of light(sim, aspect, near - 2, 4 * (half + far - near))) {
      ctx.strokeStyle = colour;
      ctx.beginPath();
      for (const p of points) ctx.lineTo(...place(p));
      ctx.stroke();
    }

    if (k.behind === "planet") {
      ctx.fillStyle = HITS;
      ctx.beginPath();
      ctx.arc(...place([0, k.distance]), SIZE.planet * scale, 0, 2 * Math.PI);
      ctx.fill();
    } else if (wall) {
      ctx.strokeStyle = "#e0e0e0";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(...place([-SIZE.wall, k.distance]));
      ctx.lineTo(...place([SIZE.wall, k.distance]));
      ctx.stroke();
    }
    // On the map, y goes right and x goes down.
    const { axes } = sim;
    if (wall) {
      const frame = cameraFrame(sim);
      const ways = across(sim, aspect).map((d): [number, number] => {
        const [x, y] = unit(rayTowards(axes, frame, d));
        return [y, -x];
      });
      viewFan(ctx, place(at), ways, 36);
    } else lookArrow(ctx, place(at), [-axes[2][1], axes[2][0]], 24, YOU);
    ctx.fillStyle = YOU;
    ctx.beginPath();
    ctx.arc(...place(at), 4, 0, 2 * Math.PI);
    ctx.fill();
    ctx.restore();

    legend(ctx, 10, height - 32, [
      [YOU, wall ? "you, and your view" : "you, and where you look"],
      ...(k.behind === "planet"
        ? ([[HITS, "the Earth, and light from it"]] as [string, string][])
        : []),
      ...(wall ? ([[SUN, "sunlight"]] as [string, string][]) : []),
    ]);
    legend(ctx, width / 2 + 20, height - 32, [
      [DEEP, "deep: pulls light in"],
      [HIGH, "high: pushes it away"],
    ]);
  }
}
