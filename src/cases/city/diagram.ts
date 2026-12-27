import { legend, title } from "../../render/diagram";
import type { DiagramContext } from "../../shell/case";
import type { Car } from "../../city/traffic";
import { BLOCK, PITCH } from "../../city/street";
import { kindOf } from "../../city/plan";
import { type V3 } from "../../relativity/worldline";
import { restDirection } from "../../relativity/observer";
import type { CameraAxes } from "./sim";

export interface CityMap {
  readonly eye: V3;
  /** The camera's axes in the city. */
  readonly axes: CameraAxes;
  readonly fovX: number;
  /** The velocity that bends the picture, along the camera's axes. */
  readonly velocity: V3;
  readonly cars: readonly Car[];
}

const COLOURS = { houses: "#4b4238", park: "#29462c", tower: "#33475c" } as const;
/** Metres from the middle of the map to its edge. */
const REACH = 130;

/**
 * The city from above, at rest: where cars are now and where you see them, and the part of the
 * city that your picture shows, which is much more than your field of view when you are fast.
 */
export function drawCityMap({ ctx, width, height }: DiagramContext, m: CityMap): void {
  const side = Math.min(width, height - 72) - 12;
  const [cx, cy] = [width / 2, 26 + side / 2];
  const scale = side / (2 * REACH);
  const at = (x: number, z: number): [number, number] => [
    cx + (x - m.eye[0]) * scale,
    cy + (z - m.eye[2]) * scale,
  ];
  ctx.save();
  ctx.beginPath();
  ctx.rect(cx - side / 2, cy - side / 2, side, side);
  ctx.clip();
  ctx.fillStyle = "#171c26";
  ctx.fillRect(cx - side / 2, cy - side / 2, side, side);
  const n = Math.ceil(REACH / PITCH) + 1;
  const [i0, j0] = [Math.round(m.eye[0] / PITCH), Math.round(m.eye[2] / PITCH)];
  for (let i = i0 - n; i <= i0 + n; i++)
    for (let j = j0 - n; j <= j0 + n; j++) {
      const [x, y] = at(i * PITCH - BLOCK, j * PITCH - BLOCK);
      ctx.fillStyle = COLOURS[kindOf(i, j)];
      ctx.fillRect(x, y, 2 * BLOCK * scale, 2 * BLOCK * scale);
    }

  // The wedge of directions in the picture, carried back into the city's frame edge by edge.
  const [right, up, back] = m.axes;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  for (let k = 0; k <= 32; k++) {
    const a = m.fovX * (k / 32 - 0.5);
    const [r, u, b] = restDirection(m.velocity, [Math.sin(a), 0, -Math.cos(a)]);
    const [east, south] = [0, 2].map((i) => r * right[i] + u * up[i] + b * back[i]);
    const l = (1.5 * side) / Math.max(1e-6, Math.hypot(east, south));
    ctx.lineTo(cx + l * east, cy + l * south);
  }
  ctx.closePath();
  ctx.fillStyle = "rgba(255, 214, 120, 0.2)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 214, 120, 0.7)";
  ctx.stroke();

  for (const c of m.cars) {
    const [sx, sy] = at(c.seen[0], c.seen[2]);
    const [nx, ny] = at(c.now[0], c.now[2]);
    ctx.strokeStyle = "rgba(140, 190, 255, 0.55)";
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(nx, ny);
    ctx.stroke();
    ctx.strokeRect(nx - 2, ny - 2, 4, 4);
    ctx.fillStyle = "#ffb454";
    ctx.fillRect(sx - 2, sy - 2, 4, 4);
  }
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(cx, cy, 3.5, 0, 2 * Math.PI);
  ctx.fill();
  ctx.restore();
  title(ctx, "The city from above, at rest");
  legend(ctx, 8, height - 32, [
    ["#ffb454", "car where you see it"],
    ["#8cbeff", "the same car now"],
    ["#ffd678", "part of the city in your picture"],
  ]);
}
