import { rayFrom, trace } from "../../pair/geometry";
import { acrossPicture, fromCamera } from "../../math/picture";
import { legend, lookArrow, title } from "../../render/diagram";
import type { DiagramContext } from "../../shell/case";
import { type Vec3, cross3, dot3, norm3 } from "../../shell/motion";
import { cameraFrame, rayTowards, viewAngle } from "./scene";
import type { PairSim } from "./sim";

const LEFT = "rgba(95,145,255,0.9)";
const RIGHT = "rgba(255,150,60,0.9)";
const SKY = "rgba(205,210,220,0.6)";
const RAYS = 25;

/** The part of v across the axis, or undefined if there is hardly any. */
function across([, y, z]: Vec3, least: number): Vec3 | undefined {
  return Math.hypot(y, z) > least ? norm3([0, y, z]) : undefined;
}

/**
 * A map of the plane through both holes and the camera, with the light that reaches the camera from across
 * picture. Rays in this plane stay in it, so the map shows all of their way. If you look out of the plane, the
 * map shows the rays from above it.
 */
export function drawPairDiagram(
  { ctx, width, height, aspect }: DiagramContext,
  sim: PairSim,
): void {
  const { k, pair, at, axes } = sim;
  const forward = axes[2].map((x) => -x) as Vec3;
  // You are at the bottom and look up, so that left and right are as in the picture.
  const side = across(at, 0.05)?.map((x) => -x) as Vec3 | undefined;
  const up = side ?? across(forward, 0.2) ?? [0, 1, 0];

  const top = 24;
  const bottom = height - 64;
  const half = Math.max(1.15 * Math.hypot(...at), 4 + 0.7 * k.apart);
  const scale = Math.min(width, bottom - top) / 2 / half;
  const place = (p: Vec3): [number, number] => [
    width / 2 + scale * p[0],
    (top + bottom) / 2 - scale * dot3(p, up),
  ];

  title(ctx, "Light that reaches you, in the plane of you and the holes");
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, top, width, bottom - top);
  ctx.clip();
  ctx.lineWidth = 1;

  const frame = cameraFrame(sim);
  const lens = { fovY: viewAngle(k), aspect };
  for (const d of acrossPicture(axes, cross3([1, 0, 0], up), lens, RAYS)) {
    const way = rayTowards(axes, frame, fromCamera(axes, d));
    const { fate, sky, path } = trace(pair, rayFrom(pair, at, way), {
      scale: 0.1,
      maxSteps: 600,
      keepPath: true,
    });
    const points = [...path!];
    if (fate === 0 || fate === 1) points.push(pair[fate].at);
    if (fate === "sky") points.push(points.at(-1)!.map((x, j) => x + 4 * half * sky[j]) as Vec3);
    ctx.strokeStyle = fate === 0 ? LEFT : fate === 1 ? RIGHT : SKY;
    ctx.beginPath();
    points.forEach((p, j) => (j === 0 ? ctx.moveTo(...place(p)) : ctx.lineTo(...place(p))));
    ctx.stroke();
  }

  // Each hole is a point on this map. Round it, the distance from which light on its way in never returns.
  pair.forEach((hole, i) => {
    if (hole.mass === 0) return;
    const p = place(hole.at);
    ctx.strokeStyle = "#e0e0e0";
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.arc(...p, Math.max(scale * hole.trap, 2), 0, 2 * Math.PI);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = i === 0 ? LEFT : RIGHT;
    ctx.beginPath();
    ctx.arc(...p, 2.5, 0, 2 * Math.PI);
    ctx.fill();
  });
  lookArrow(ctx, place(at), [forward[0], dot3(forward, up)], 24, "#ff7a50");
  ctx.fillStyle = "#ff7a50";
  ctx.beginPath();
  ctx.arc(...place(at), 4, 0, 2 * Math.PI);
  ctx.fill();
  ctx.restore();

  const one = pair[1].mass === 0;
  legend(ctx, 10, height - 46, [
    ["#ff7a50", "you, and where you look"],
    [SKY, "from the sky"],
    ["#e0e0e0", "within: no way back for light going in"],
    ...(one
      ? ([[LEFT, "dark: ends at the hole"]] as [string, string][])
      : ([[LEFT, "dark: ends at the left hole"]] as [string, string][])),
  ]);
  if (!one) legend(ctx, width / 2 + 40, height - 4, [[RIGHT, "right hole"]]);
}
