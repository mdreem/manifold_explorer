import type { FramePose } from "../../ground/frame-ground";
import type { Walker } from "../../ground/ground";
import { type Mat4, multiply } from "../../math/mat4";
import type { Vec4 } from "../../math/vec4";
import { IN_VIEW, legend, title, viewFan } from "../../render/diagram";
import type { DiagramContext } from "../../shell/case";
import type { WorldSetup } from "./world";

/**
 * A map of the domain from above: the crowd, you, and what part of the directions is in the picture. `ways` go across
 * the picture as (right, ahead) of you.
 */
export function drawGroundMap(
  d: DiagramContext,
  w: WorldSetup,
  you: Mat4,
  crowd: readonly Walker<FramePose>[],
  ways: readonly (readonly [number, number])[],
): void {
  const { ctx, width, height } = d;
  title(ctx, w.diagramTitle);
  const side = Math.min(width, height - 60) - 20;
  const x0 = (width - side) / 2,
    y0 = 28;
  const pos = (m: Mat4): Vec4 => [m[12], m[13], m[14], m[15]] as unknown as Vec4;
  const step = 0.05 * w.size;
  const at = (x: number, z: number) =>
    w.coords(pos(multiply(you, w.surface.space.translation(x, 0, z))));
  // Seen from above, your right lies clockwise of where you face. The flat coordinates of
  // some floors come out seen from below; mirror those, or a right turn shows as a left one.
  const [p0, ahead, right] = [at(0, 0), at(0, -step), at(step, 0)];
  const turn = (ahead[0] - p0[0]) * (right[1] - p0[1]) - (ahead[1] - p0[1]) * (right[0] - p0[0]);
  const sx = turn < 0 ? -1 : 1;
  const toScreen = (c: [number, number]): [number, number] => [
    x0 + ((sx * c[0]) / w.size + 0.5) * side,
    y0 + (c[1] / w.size + 0.5) * side,
  ];
  ctx.fillStyle = "#0b0f1a";
  ctx.strokeStyle = "#3a4660";
  ctx.fillRect(x0, y0, side, side);
  ctx.strokeRect(x0, y0, side, side);
  w.drawMap?.(ctx, toScreen);
  for (const a of crowd) {
    const [x, y] = toScreen(w.coords(pos(a.pose.frame)));
    ctx.fillStyle = "rgba(160,200,255,0.85)";
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, 2 * Math.PI);
    ctx.fill();
  }
  const [px, py] = toScreen(p0);
  const [ax, ay] = toScreen(ahead);
  const dx = ax - px,
    dy = ay - py;
  const l = Math.hypot(dx, dy) || 1;
  // Your right lies clockwise of where you face.
  const onMap = ([right, on]: readonly [number, number]): [number, number] => [
    (on * dx - right * dy) / l,
    -(on * dy + right * dx) / l,
  ];
  viewFan(ctx, [px, py], ways.map(onMap), 0.16 * side);
  ctx.fillStyle = "#ff7a50";
  ctx.beginPath();
  ctx.arc(px, py, 4.5, 0, 2 * Math.PI);
  ctx.fill();
  legend(ctx, 10, height - 36, [
    ["#ff7a50", "you"],
    [IN_VIEW, "directions in your picture"],
    ["rgba(160,200,255,0.85)", "crowd (one domain; the rest are copies)"],
  ]);
}
