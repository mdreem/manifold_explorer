import { BALL, levels, potential } from "../../noise/field";
import { type Ray, stepLength, trace, unit } from "../../noise/geometry";
import { legend, title } from "../../render/diagram";
import type { DiagramContext } from "../../shell/case";
import type { Vec3 } from "../../shell/motion";
import { SIZE, cameraFrame, noiseOf, rayTowards, viewAngle } from "./scene";
import type { NoiseSim } from "./sim";

const RAY = "rgba(225,228,235,0.5)";
const SUN = "rgba(255,214,120,0.4)";
const HITS = "#6fd08c";
const YOU = "#ff7a50";
const DEEP = "#5f91ff";
const HIGH = "#d0683c";
const RAYS = 31;
const BEAMS = 57;
/** Points along each side of the picture of the noise. */
const DOTS = 110;

/**
 * A map from above, at your height: the noise, and the light that reaches you, or, with the wall, sunlight on its
 * way there. Rays also bend up and down, out of the map. It shows them from above.
 */
export class NoiseMap {
  private picture?: HTMLCanvasElement;
  private shown = "";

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

  draw({ ctx, width, height }: DiagramContext, sim: NoiseSim): void {
    const { k, at, axes } = sim;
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
    const noise = noiseOf(k);
    const all = levels(noise);
    const step = stepLength(noise, 0.12);
    const follow = (ray: Ray, colour: string): void => {
      const { end, out, path } = trace(all, ray, step, { maxSteps: 600, keepPath: true });
      let on = 4 * (half + far - near);
      if (wall && end.way[1] > 0) on = (k.distance - end.at[1]) / end.way[1];
      // The planet ends a ray that hits it.
      const from = [end.at[0], end.at[1] - k.distance, end.at[2]];
      const b = from.reduce((sum, x, i) => sum + x * end.way[i], 0);
      const d = b * b - from.reduce((sum, x) => sum + x * x, 0) + SIZE.planet ** 2;
      const hits = k.behind === "planet" && out && d > 0 && b < 0;
      if (hits) on = -b - Math.sqrt(d);
      ctx.strokeStyle = hits ? HITS : colour;
      ctx.beginPath();
      for (const p of path!) ctx.lineTo(...place(p));
      if (out) ctx.lineTo(...place(end.at.map((x, i) => x + on * end.way[i])));
      ctx.stroke();
    };
    if (wall) {
      for (let i = 0; i < BEAMS; i++) {
        const x = SIZE.wall * ((2 * i) / (BEAMS - 1) - 1);
        follow({ at: [x, near - 2, Math.max(-BALL, Math.min(at[2], BALL))], way: [0, 1, 0] }, SUN);
      }
    } else {
      const frame = cameraFrame(sim);
      const wide = viewAngle(k) * 1.4;
      const [right, , back] = axes;
      for (let i = 0; i < RAYS; i++) {
        const a = wide * (i / (RAYS - 1) - 0.5);
        const d = right.map((x, c) => Math.sin(a) * x - Math.cos(a) * back[c]) as Vec3;
        follow({ at, way: unit(rayTowards(axes, frame, d)) }, RAY);
      }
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
    ctx.fillStyle = YOU;
    ctx.beginPath();
    ctx.arc(...place(at), 4, 0, 2 * Math.PI);
    ctx.fill();
    ctx.restore();

    legend(ctx, 10, height - 32, [
      [YOU, "you"],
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
