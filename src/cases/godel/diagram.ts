import { type Flat, lightFrom, seenFrom, turned } from "../../godel/geometry";
import { momentAt } from "../../godel/trip";
import { acrossPicture, fromCamera } from "../../math/picture";
import { restDirection } from "../../relativity/observer";
import { legend, lookArrow, title } from "../../render/diagram";
import type { DiagramContext } from "../../shell/case";
import { boostVelocity } from "../observer-boost";
import { COLUMN, earthSeen, edgeOf, facing, travellerSeen } from "./scene";
import type { GodelSim } from "./sim";

const LIGHT_RAY = "rgba(255,214,120,0.55)";
const YOUNGER = "#7fd8c8";
const OLDER = "#e58cff";
const RAYS = 9;
/** Nearly flat space shows this much (m). */
const MOST = 30;

/**
 * The map: your plane from above with you in the middle, looking up. The light is what arrives across the picture. It goes round and comes back,
 * and all of it stays inside the edge of sight.
 */
export function drawGodelDiagram(
  { ctx, width, height, aspect }: DiagramContext,
  sim: GodelSim,
): void {
  const { k, at } = sim;
  const R = edgeOf(k);
  const top = 24;
  const bottom = height - 50;
  const centre: Flat = [width / 2, (top + bottom) / 2];
  const half = Math.min(1.12 * R, MOST);
  const scale = Math.min(width, bottom - top) / 2 / half;
  const [fx, fy] = facing(sim);
  const ahead = Math.atan2(fy, fx);
  const place = (q: Flat): [number, number] => {
    const [x, y] = turned(q, Math.PI / 2 - ahead);
    return [centre[0] + scale * x, centre[1] - scale * y];
  };
  const line = (points: readonly [number, number][]): void => {
    ctx.beginPath();
    points.forEach((p, i) => (i === 0 ? ctx.moveTo(...p) : ctx.lineTo(...p)));
    ctx.stroke();
  };
  const dot = (q: Flat, colour: string, r: number): void => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(...place(q), r, 0, 2 * Math.PI);
    ctx.fill();
  };

  title(ctx, "Level light that reaches you, from above");
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, top, width, bottom - top);
  ctx.clip();
  ctx.lineWidth = 1;

  ctx.fillStyle = "#0b0f1a";
  ctx.strokeStyle = "#ff5a48";
  ctx.beginPath();
  ctx.arc(...centre, scale * R, 0, 2 * Math.PI);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = LIGHT_RAY;
  const lens = { fovY: (k.fov * Math.PI) / 180, aspect };
  for (const way of acrossPicture(sim.axes, [0, 0, 1], lens, RAYS)) {
    const [x, y] = fromCamera(sim.axes, restDirection(boostVelocity(k), way));
    const a = Math.atan2(y, x);
    const long = Math.min(Math.PI * R, 3 * MOST);
    line(
      Array.from({ length: 49 }, (_, j) =>
        place(lightFrom(R, [Math.cos(a), Math.sin(a), 0], (long * j) / 48).q),
      ),
    );
  }

  if (k.lanterns) dot(seenFrom(R, [at[0], at[1]], COLUMN).q, "#ffd25a", 3);
  const earth = earthSeen(sim);
  if (earth) dot(earth.q, "#5a9bff", 4.5);

  const seen = travellerSeen(sim);
  if (seen) {
    ctx.setLineDash([2, 4]);
    for (const part of seen.parts) {
      ctx.strokeStyle = part[0].own < (sim.trip?.own ?? 0) / 2 ? YOUNGER : OLDER;
      line(part.map((m) => place(m.q)));
    }
    ctx.setLineDash([]);
    // Where they are now, by the camera's clock.
    if (seen.before.to > 0) dot(seen.before.q, YOUNGER, 3.5);
    if (seen.after && seen.after.from <= 0) dot(seen.after.q, OLDER, 3.5);
    for (const part of seen.parts)
      if (part[0].t < 0 && part[part.length - 1].t > 0) {
        const [m] = momentAt(part, 0);
        dot(m.q, m.own < (sim.trip?.own ?? 0) / 2 ? YOUNGER : OLDER, 3.5);
      }
  }
  lookArrow(ctx, centre, [0, 1], 24, "#ff7a50");
  dot([0, 0], "#ff7a50", 4);
  ctx.restore();

  legend(ctx, 10, height - 34, [
    ["#ff7a50", "you, and where you look"],
    ["#ff5a48", "edge of sight"],
  ]);
  if (seen)
    legend(ctx, width / 2 - 20, height - 34, [
      [YOUNGER, "traveller, before the loop"],
      ...(seen.after ? ([[OLDER, "the same one, after it"]] as [string, string][]) : []),
    ]);
}
