import { legend, title } from "../../render/diagram";
import type { DiagramContext } from "../../shell/case";
import { type Vec3, dot3, norm3 } from "../../shell/motion";
import { drift, outrunRadius, radiusAt, trace } from "../../warp/geometry";
import { SHIP_PLACE } from "../../warp/params";
import { bubbleOf, cameraFrame, halfWidthOf, rayTowards, shipSizeOf } from "./scene";
import type { WarpSim } from "./sim";

const BLUER = "rgba(120,175,255,0.85)";
const SAME = "rgba(215,215,215,0.75)";
const REDDER = "rgba(255,125,90,0.85)";
const RAYS = 17;

/** By how much the light changed from where it left to the eye (1: not at all). */
const colourOf = (g: number): string => (g > 1.05 ? BLUER : g < 0.95 ? REDDER : SAME);

/** The part of v across the flight, or undefined if there is hardly any. */
function across([, y, z]: Vec3, least: number): Vec3 | undefined {
  return Math.hypot(y, z) > least ? norm3([0, y, z]) : undefined;
}

/**
 * A map that travels with the bubble: the plane through its line of flight and the camera, with the
 * light that reaches the camera from across its field of view.
 */
export function drawWarpDiagram({ ctx, width, height }: DiagramContext, sim: WarpSim): void {
  const { k, at, axes } = sim;
  const b = bubbleOf(k);
  const forward = axes[2].map((x) => -x) as Vec3;
  // Outside, you are at the bottom and look up, so that left and right are as in the picture.
  const out = across(at, 0.3 * b.radius)?.map((x) => -x) as Vec3 | undefined;
  const side = out ?? across(forward, 0.2) ?? [0, 1, 0];

  const top = 24;
  const bottom = height - 50;
  const centre: [number, number] = [width / 2, (top + bottom) / 2];
  const half = Math.max(2.2 * b.radius, 1.15 * Math.hypot(...at));
  const scale = Math.min(width, bottom - top) / 2 / half;
  // Flight goes right, `side` goes up.
  const place = (x: number, y: number): [number, number] => [
    centre[0] + scale * x,
    centre[1] - scale * y,
  ];
  const line = (points: readonly [number, number][]) => {
    ctx.beginPath();
    points.forEach((p, i) => (i === 0 ? ctx.moveTo(...p) : ctx.lineTo(...p)));
    ctx.stroke();
  };
  const circle = (r: number) => {
    ctx.beginPath();
    ctx.arc(...centre, scale * r, 0, 2 * Math.PI);
  };

  title(ctx, "Light that reaches you, on a map that moves with the bubble");
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, top, width, bottom - top);
  ctx.clip();
  ctx.lineWidth = 1;

  // The rows of beacons.
  if (k.track !== "none") {
    ctx.strokeStyle = "#2c3a55";
    ctx.setLineDash([1, 5]);
    for (const y of [-halfWidthOf(k), halfWidthOf(k)])
      line([place(-half * 4, y), place(half * 4, y)]);
    ctx.setLineDash([]);
  }

  // The wall, from where space moves along at 9/10 of the bubble's speed to where it does at 1/10.
  ctx.fillStyle = "rgba(150,110,230,0.28)";
  circle(radiusAt(b, 0.1));
  ctx.fill();
  ctx.fillStyle = "#0b0f1a";
  circle(radiusAt(b, 0.9));
  ctx.fill();
  const outrun = outrunRadius(b);
  if (Number.isFinite(outrun)) {
    ctx.strokeStyle = "#ffd25a";
    ctx.setLineDash([4, 4]);
    circle(outrun);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  const frame = cameraFrame(sim);
  const middle = Math.atan2(dot3(forward, side), forward[0]);
  const fov = (k.fov * Math.PI) / 180;
  for (let i = 0; i < RAYS; i++) {
    const angle = middle + fov * (i / (RAYS - 1) - 0.5);
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const q = rayTowards(axes, frame, [c, s * side[1], s * side[2]]);
    const ray = trace(b, at, q, { scale: 0.3, maxSteps: 400, keepPath: true });
    const sent = Math.hypot(...ray.end.q);
    ctx.strokeStyle = ray.out ? colourOf(1 / sent) : REDDER;
    const points = ray.path!.map((p) => place(p[0], dot3(p, side)));
    if (ray.out) {
      const d = drift(b, ray.end.q);
      const long = (6 * half) / Math.max(Math.hypot(...d), 1e-3);
      const [x, y, z] = ray.end.at.map((p, j) => p + long * d[j]);
      points.push(place(x, dot3([x, y, z], side)));
    }
    line(points);
  }

  // Which way it goes, the ship, and you.
  ctx.strokeStyle = "#c8d0e0";
  const tip = place(1.45 * b.radius, 0);
  line([place(1.1 * b.radius, 0), tip]);
  line([[tip[0] - 5, tip[1] - 4], tip, [tip[0] - 5, tip[1] + 4]]);
  const dot = (p: [number, number], colour: string, r: number) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(...p, r, 0, 2 * Math.PI);
    ctx.fill();
  };
  if (k.ship) {
    const ship = SHIP_PLACE.map((x) => shipSizeOf(k) * x) as Vec3;
    dot(place(ship[0], dot3(ship, side)), "#7fd8c8", 3);
  }
  dot(place(at[0], dot3(at, side)), "#ff7a50", 4);
  ctx.restore();

  legend(ctx, 10, height - 34, [
    [BLUER, "arrives bluer"],
    [REDDER, "arrives redder"],
  ]);
  legend(ctx, width / 2 - 20, height - 34, [
    ["#ff7a50", "you"],
    ...(Number.isFinite(outrun)
      ? ([["#ffd25a", "beyond: too fast to keep up"]] as [string, string][])
      : []),
  ]);
}
