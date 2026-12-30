import { edgeOf, followRay, kmOf, LIGHT_RING, visibleShare } from "../../neutron/star";
import { acrossPicture, fromCamera } from "../../math/picture";
import { legend, lookArrow, title } from "../../render/diagram";
import type { DiagramContext } from "../../shell/case";
import { type Vec3, cross3, dot3, norm3 } from "../../shell/motion";
import { radiusOf, seenAtRest } from "./scene";
import type { StarSim } from "./sim";

const YOU = "#ff7a50";
const GROUND = "#7fd8c8";
const SKY = "rgba(150,170,215,0.55)";
const RING = "#ffd25a";
/** Rays to the star on either side of its middle, and rays that pass it. */
const TO_STAR = 6;
const PAST = [1.08, 1.3, 1.7];
/** Room below you, in radii of the star: near the ground your view goes up from there. */
const BELOW = 0.6;

/**
 * A map from the side: you at the bottom, the star above, the light that reaches you, and the part of the ground
 * that it comes from. The map lies in the plane of the star's middle and where you look, with your view to the right. Distances from the centre are as r says, so circles have their true length.
 */
export function drawStarDiagram(
  { ctx, width, height, aspect }: DiagramContext,
  sim: StarSim,
): void {
  const { k, at } = sim;
  const unit = kmOf(k.mass);
  const radius = radiusOf(k);
  const r = Math.hypot(...at) / unit;

  const top = 24;
  const bottom = height - 50;
  // Up close the whole star does not fit, so it shrinks no further than this.
  const above = radius * 1.7;
  const scale = Math.min((bottom - top) / (above + r + BELOW * radius), width / 2 / (radius * 1.7));
  const centre: [number, number] = [width / 2, top + scale * above];
  // `angle` counts from you, about the centre.
  const place = (rr: number, angle: number): [number, number] => [
    centre[0] + scale * rr * Math.sin(angle),
    centre[1] + scale * rr * Math.cos(angle),
  ];
  const line = (points: readonly [number, number][]) => {
    ctx.beginPath();
    points.forEach((p, i) => (i === 0 ? ctx.moveTo(...p) : ctx.lineTo(...p)));
    ctx.stroke();
  };
  const circle = (rr: number) => {
    ctx.beginPath();
    ctx.arc(...centre, scale * rr, 0, 2 * Math.PI);
  };

  title(ctx, "The light that reaches you, and the ground it comes from");
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, top, width, bottom - top);
  ctx.clip();

  ctx.fillStyle = "#1b2436";
  circle(radius);
  ctx.fill();
  if (radius < LIGHT_RING) {
    ctx.strokeStyle = RING;
    ctx.setLineDash([4, 4]);
    circle(LIGHT_RING);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  const rays = (aim: number, colour: string, sides: readonly number[] = [-1, 1]) => {
    ctx.strokeStyle = colour;
    for (const side of sides) {
      if (k.bending) {
        const ray = followRay(radius, r, aim, { h: 0.1, keepPath: true });
        const points = ray.path!.map(([rr, angle]) => place(rr, side * angle));
        if (!ray.hit) points.push(place(100 * r, side * ray.angle));
        line(points);
      } else {
        const half = Math.asin(Math.min(1, (r * Math.sin(aim)) / radius));
        const meets = aim < Math.asin(Math.min(1, radius / r));
        line([
          place(r, 0),
          meets ? place(radius, side * (half - aim)) : place(100 * r, side * (Math.PI - aim)),
        ]);
      }
    }
  };
  const edge = k.bending ? edgeOf(radius, r) : Math.asin(Math.min(1, radius / r));
  ctx.lineWidth = 1;
  for (const wide of PAST) if (wide * edge < 2.8) rays(wide * edge, SKY);
  for (let i = 0; i <= TO_STAR; i++) rays((edge * 0.9999 * (i + 0.02)) / (TO_STAR + 0.02), GROUND);

  // The edges of the picture.
  const out = norm3(at);
  const forward = sim.axes[2].map((x) => -x) as Vec3;
  const level = (v: Vec3) => v.map((x, i) => x - dot3(v, out) * out[i]) as Vec3;
  // Straight up or down, the camera's up is level.
  const beside = level(forward);
  const right = norm3(Math.hypot(...beside) > 1e-3 ? beside : level(sim.axes[1]));
  const lens = { fovY: (k.fov * Math.PI) / 180, aspect };
  for (const d of acrossPicture(sim.axes, cross3(out, right), lens, 2)) {
    const way = seenAtRest(sim, fromCamera(sim.axes, d));
    const aim = Math.acos(Math.min(Math.max(-dot3(way, out), -1), 1));
    ctx.lineWidth = 1.5;
    rays(aim, YOU, [dot3(way, right) < 0 ? -1 : 1]);
  }

  // The ground in sight.
  const share = k.bending ? visibleShare(radius, r) : (1 - radius / r) / 2;
  const reach = Math.acos(1 - 2 * share);
  ctx.strokeStyle = GROUND;
  ctx.lineWidth = 4;
  ctx.beginPath();
  // Canvas angles count from the right, clockwise: straight down, where you are, is π/2.
  ctx.arc(...centre, scale * radius, Math.PI / 2 - reach, Math.PI / 2 + reach);
  ctx.stroke();

  lookArrow(ctx, place(r, 0), [dot3(forward, right), -dot3(forward, out)], 24, YOU);
  ctx.fillStyle = YOU;
  ctx.beginPath();
  ctx.arc(...place(r, 0), 4, 0, 2 * Math.PI);
  ctx.fill();
  ctx.restore();

  legend(ctx, 10, height - 34, [
    [GROUND, "ground in sight"],
    [SKY, "light of stars"],
  ]);
  legend(ctx, width / 2 + 10, height - 34, [
    [YOU, "you, where you look, edges"],
    ...(radius < LIGHT_RING ? ([[RING, "light can go round here"]] as [string, string][]) : []),
  ]);
}
