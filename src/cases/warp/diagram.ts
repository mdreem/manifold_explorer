import { acrossPicture, fromCamera } from "../../math/picture";
import { legend, lookArrow, title, viewFan } from "../../render/diagram";
import type { DiagramContext } from "../../shell/case";
import { type Vec3, cross3, dot3, norm3 } from "../../shell/motion";
import { placeAt, sightsOf } from "../../warp/arrival";
import { drift, imagesOf, outrunRadius, radiusAt, trace } from "../../warp/geometry";
import {
  FAR_AWAY,
  bubbleOf,
  cameraFrame,
  halfWidthOf,
  hostOf,
  rayTowards,
  shipOf,
  speedNow,
  stopOf,
} from "./scene";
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

const NOW = "#ffffff";
const SEEN = "#7fd8c8";
const OLDER = "#ff9a6a";
const YOU = "#ffd25a";
const WAITING = "#b79bff";

const lensOf = ({ k }: WarpSim, aspect: number) => ({ fovY: (k.fov * Math.PI) / 180, aspect });

export function drawWarpDiagram(d: DiagramContext, sim: WarpSim): void {
  if (sim.k.seat === "aboard") drawAboard(d, sim);
  else drawTrack(d, sim);
}

/** An old image further back than this is left out, so that the rest does not shrink to nothing. */
const FURTHEST = 60;

/** Where the bubble is seen, along x and counted from where it is now. */
function imagesNow({ k, at, place, clock }: WarpSim): { ship?: number; old?: number } {
  if (k.seat !== "ahead") return imagesOf(bubbleOf(k), at);
  const now = placeAt(stopOf(k), clock);
  const { ship, old } = sightsOf(stopOf(k), k.radius, place, clock);
  return {
    ship: ship && ship.x - now,
    old: old && old.x > -FURTHEST ? old.x - now : undefined,
  };
}

/**
 * A map at rest with the track, for those outside. Faster than light the bubble is far from where it is
 * seen, and is seen in two places at once. On a map that moves with it they would all be one.
 */
function drawTrack({ ctx, width, height, aspect }: DiagramContext, sim: WarpSim): void {
  const { k, at } = sim;
  const b = bubbleOf(k);
  const away = Math.hypot(at[1], at[2]);
  const { ship, old } = imagesNow(sim);
  // The ship that waits, if there is one.
  const host = k.seat === "ahead" && k.ship ? at[0] - sim.place[0] + hostOf(k).at[0] : undefined;
  const images = [
    { x: old, colour: OLDER },
    { x: ship, colour: SEEN },
  ].flatMap(({ x, colour }) => (x === undefined ? [] : [{ x, colour }]));
  const top = 24;
  const bottom = height - 50;

  // Flight goes right and you are at the bottom. All of it fits.
  // Where it arrives the map is wide from the start, so that the ship is on it while it is still far away.
  const far = k.seat === "ahead" ? at[0] - sim.place[0] - FAR_AWAY : 0;
  const xs = [0, far, at[0], host ?? 0, ...images.map((i) => i.x)];
  const margin = 1.6 * b.radius;
  const left = Math.min(...xs) - margin;
  const right = Math.max(...xs) + margin;
  const tall = away + 2 * margin;
  const scale = Math.min(width / (right - left), (bottom - top) / tall);
  const place = (x: number, y: number): [number, number] => [
    width / 2 + scale * (x - (left + right) / 2),
    (top + bottom) / 2 - scale * (y + away / 2),
  ];

  title(ctx, "Where the bubble is, and where you see it");
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, top, width, bottom - top);
  ctx.clip();
  ctx.lineWidth = 1;

  // Its way.
  ctx.strokeStyle = "#2c3a55";
  ctx.setLineDash([1, 5]);
  ctx.beginPath();
  ctx.moveTo(0, place(0, 0)[1]);
  ctx.lineTo(width, place(0, 0)[1]);
  ctx.stroke();
  ctx.setLineDash([]);

  const you = place(at[0], -away);
  const ring = (x: number, colour: string) => {
    ctx.strokeStyle = colour;
    ctx.beginPath();
    ctx.arc(...place(x, 0), Math.max(scale * b.radius, 4), 0, 2 * Math.PI);
    ctx.stroke();
  };
  const dot = (p: [number, number], colour: string, r: number) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(...p, r, 0, 2 * Math.PI);
    ctx.fill();
  };

  for (const { x, colour } of images) {
    ctx.strokeStyle = colour;
    ctx.beginPath();
    ctx.moveTo(...you);
    ctx.lineTo(...place(x, 0));
    ctx.stroke();
    // Dashed: it only looks as if it were there.
    ctx.setLineDash([3, 3]);
    ring(x, colour);
    ctx.setLineDash([]);
    if (k.ship && x === ship) dot(place(x, 0), colour, 2);
  }

  // Where it really is, whether anybody can see it or not.
  ctx.lineWidth = 2;
  ring(0, NOW);
  ctx.lineWidth = 1;
  const [nowX, nowY] = place(0, 0);
  if (k.ship) {
    ctx.fillStyle = NOW;
    ctx.beginPath();
    ctx.moveTo(nowX + 7, nowY);
    ctx.lineTo(nowX - 5, nowY - 5);
    ctx.lineTo(nowX - 5, nowY + 5);
    ctx.fill();
  }
  ctx.fillStyle = NOW;
  ctx.font = "12px ui-sans-serif, system-ui";
  ctx.textAlign = "center";
  const label = "really here";
  const wide = ctx.measureText(label).width / 2 + 4;
  ctx.fillText(
    label,
    Math.min(Math.max(nowX, wide), width - wide),
    nowY - Math.max(scale * b.radius, 7) - 6,
  );
  if (host !== undefined) dot(place(host, 0), WAITING, 3);
  if (speedNow(sim) > 0) {
    const [x, y] = place(1.2 * b.radius, 0);
    ctx.beginPath();
    ctx.moveTo(x, y - 4);
    ctx.lineTo(x + 5, y);
    ctx.lineTo(x, y + 4);
    ctx.stroke();
  }
  // Up on the map is towards the bubble's way.
  const towards = across(at, 1e-6)?.map((x) => -x) as Vec3 | undefined;
  const up = towards ?? [0, 1, 0];
  const frame = cameraFrame(sim);
  const ways = acrossPicture(sim.axes, cross3([1, 0, 0], up), lensOf(sim, aspect), RAYS);
  viewFan(
    ctx,
    you,
    ways.map((d): [number, number] => {
      const way = norm3(rayTowards(sim.axes, frame, fromCamera(sim.axes, d)));
      return [way[0], dot3(way, up)];
    }),
    36,
  );
  dot(you, YOU, 4);
  ctx.restore();

  legend(ctx, 10, height - 34, [
    [NOW, "where it really is now"],
    [YOU, "you, and your view"],
    ...(host !== undefined ? ([[WAITING, "the ship that waits"]] as [string, string][]) : []),
  ]);
  legend(ctx, width / 2 - 20, height - 34, [
    [SEEN, ship === undefined ? "not in sight yet" : "where you see it"],
    ...(old !== undefined ? ([[OLDER, "its old light, going back"]] as [string, string][]) : []),
  ]);
}

/**
 * For those on board, a map that travels with the bubble: the plane through its line of flight and the camera, with the
 * light that reaches the camera from across its picture.
 */
function drawAboard({ ctx, width, height, aspect }: DiagramContext, sim: WarpSim): void {
  const { k, at, axes } = sim;
  const b = bubbleOf(k);
  const forward = axes[2].map((x) => -x) as Vec3;
  // Further out, you are at the bottom and look up, so that left and right are as in the picture.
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
  for (const d of acrossPicture(axes, cross3([1, 0, 0], side), lensOf(sim, aspect), RAYS)) {
    const q = rayTowards(axes, frame, fromCamera(axes, d));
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
    const ship = shipOf(k).at;
    dot(place(ship[0], dot3(ship, side)), "#7fd8c8", 3);
  }
  const you = place(at[0], dot3(at, side));
  lookArrow(ctx, you, [forward[0], dot3(forward, side)], 24, "#ff7a50");
  dot(you, "#ff7a50", 4);
  ctx.restore();

  legend(ctx, 10, height - 34, [
    [BLUER, "arrives bluer"],
    [REDDER, "arrives redder"],
  ]);
  legend(ctx, width / 2 - 20, height - 34, [
    ["#ff7a50", "you, and where you look"],
    ...(Number.isFinite(outrun)
      ? ([["#ffd25a", "beyond: too fast to keep up"]] as [string, string][])
      : []),
  ]);
}
