import { clockText } from "../../city/clock";
import { homeByTraveller } from "../../relativity/round-trip";
import type { DiagramContext } from "../../shell/case";
import type { Twins } from "./twins";

const HOME = "#ffb454";
const TRAVELLER = "#7fd0ff";
const LIGHT = "#fff27a";
const NOW = "#c79bff";
const PALE = "#9aa6c0";

type Point = readonly [away: number, home: number];

/**
 * The twins' trip in space and time (a Minkowski diagram): time by the clocks at home goes up and
 * distance from home to the right, in seconds and light-seconds of the same length, so light goes at
 * 45°. Beside it are the clocks as whichever twin you are has them.
 */
export function drawTrip({ ctx, width, height }: DiagramContext, twins: Twins): void {
  const size = Math.max(0.8, Math.min(1.7, height / 340, width / 440));
  const right = Math.min(205 * size, 0.5 * width);
  ctx.save();
  ctx.lineCap = "round";
  drawWays(ctx, width - right, height, size, twins);
  drawClocks(ctx, width - right, size, twins);
  ctx.restore();
}

const font = (size: number, px: number, weight = ""): string =>
  `${weight} ${px * size}px ui-sans-serif, system-ui`;

function drawWays(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  size: number,
  twins: Twins,
): void {
  const { trip } = twins;
  const far = trip.turn.away;
  const [left, top, bottom] = [30 * size, 34 * size, 24 * size];
  const scale = Math.min(
    (height - top - bottom) / (trip.home + 0.6),
    (width - left - 26 * size) / far,
  );
  const x0 = left + Math.max(0, (width - left - far * scale) / 3);
  const at = ([away, home]: Point): [number, number] => [
    x0 + away * scale,
    height - bottom - home * scale,
  ];
  const line = (points: readonly Point[], colour: string, thick: number, dash: number[] = []) => {
    ctx.beginPath();
    for (const p of points) ctx.lineTo(...at(p));
    ctx.setLineDash(dash);
    ctx.lineWidth = thick * size;
    ctx.strokeStyle = colour;
    ctx.stroke();
    ctx.setLineDash([]);
  };
  const dot = (p: Point, colour: string, r: number): void => {
    ctx.beginPath();
    ctx.arc(...at(p), r * size, 0, 2 * Math.PI);
    ctx.fillStyle = colour;
    ctx.fill();
  };

  ctx.fillStyle = PALE;
  ctx.font = font(size, 11);
  ctx.textAlign = "left";
  ctx.fillText("time ↑   distance →   light at 45°", 8 * size, 15 * size);

  // The ways, bright as far as each of them has come by the clocks at home.
  const now = Math.min(trip.home, Math.max(0, twins.home));
  const n = 160;
  const way = (from: number, to: number): Point[] =>
    Array.from({ length: n + 1 }, (_, i) => {
      const m = trip.atHome(from + ((to - from) * i) / n);
      return [m.away, m.home];
    });
  ctx.globalAlpha = 0.4;
  line([[0, 0], [0, trip.home]], HOME, 1.5); // prettier-ignore
  line(way(0, trip.home), TRAVELLER, 1.5);
  ctx.globalAlpha = 1;
  line([[0, 0], [0, now]], HOME, 3); // prettier-ignore
  line(way(0, now), TRAVELLER, 3);

  // A mark for every second on each of the two clocks, or fewer on a long trip.
  const step = Math.max(1, Math.ceil((14 * size) / scale));
  ctx.textAlign = "right";
  for (let s = 0; s <= trip.home + 1e-6; s += step) {
    dot([0, s], HOME, 2.6);
    const [x, y] = at([0, s]);
    ctx.fillStyle = HOME;
    ctx.fillText(String(s), x - 7 * size, y + 4 * size);
  }
  ctx.textAlign = "left";
  for (let s = step; s <= trip.own; s += step) {
    const m = trip.atOwn(s);
    dot([m.away, m.home], TRAVELLER, 2.6);
    const [x, y] = at([m.away, m.home]);
    ctx.fillStyle = TRAVELLER;
    ctx.fillText(String(s), x + 7 * size, y + 4 * size);
  }

  if (twins.home > 0 && twins.home < trip.home) {
    const m = twins.traveller;
    if (twins.seat === "travel") {
      const you: Point = [m.away, m.home];
      line([[0, homeByTraveller(m)], you], NOW, 2, [5 * size, 5 * size]); // prettier-ignore
      // It comes from the clock, which stands a little behind the start.
      const behind = twins.clockBehind;
      const sent = m.home - m.away - behind;
      line([[-behind, sent], you], LIGHT, 2); // prettier-ignore
      dot([-behind, sent], LIGHT, 2.6);
      dot(you, "#ffffff", 5);
    } else {
      const seen = twins.car().moment;
      const you: Point = [0, twins.home];
      line([you, [m.away, m.home]], NOW, 2, [5 * size, 5 * size]);
      line([[seen.away, seen.home], you], LIGHT, 2);
      dot(you, "#ffffff", 5);
    }
  }
}

function drawClocks(ctx: CanvasRenderingContext2D, x: number, size: number, twins: Twins): void {
  const { own, seen, reckoned } = twins.readings();
  const travelling = twins.seat === "travel";
  const { trip } = twins;
  const under = twins.home > 0 && twins.home < trip.home;
  // How fast the other clock goes, against yours.
  const speed = travelling ? twins.traveller.speed : twins.car().moment.speed;
  const { speed: v, away } = twins.traveller;
  const turning = travelling && away > trip.turn.away / 2 && Math.abs(v) < trip.speed - 1e-6;
  const doppler = Math.sqrt((1 - speed) / (1 + speed));
  const pace = (times: number): string => (under ? `×${times.toFixed(2)}` : "");
  const [yours, theirs] = travelling ? [TRAVELLER, HOME] : [HOME, TRAVELLER];

  const row = (
    y: number,
    label: string,
    mark: string | undefined,
    value: number,
    colour: string,
    rate: string,
  ): void => {
    ctx.textAlign = "left";
    ctx.font = font(size, 11.5);
    ctx.fillStyle = "#c8d0e0";
    let from = x;
    if (mark) {
      ctx.fillStyle = mark;
      ctx.fillRect(x, y - 9 * size, 9 * size, 9 * size);
      ctx.fillStyle = "#c8d0e0";
      from += 14 * size;
    }
    ctx.fillText(label, from, y);
    ctx.font = font(size, 32, "600");
    ctx.fillStyle = colour;
    ctx.fillText(clockText(value), x, y + 34 * size);
    const wide = ctx.measureText(clockText(value)).width;
    ctx.font = font(size, 13);
    ctx.fillText(`s  ${rate}`, x + wide + 6 * size, y + 34 * size);
  };
  row(36 * size, "Your clock", undefined, own, yours, "");
  row(100 * size, "Your twin's, as you see it", LIGHT, seen, theirs, pace(doppler));
  const leaps = turning ? "leaps ahead" : pace(Math.sqrt(1 - v * v));
  row(164 * size, "Your twin's now, by reckoning", NOW, reckoned, theirs, leaps);

  ctx.font = font(size, 11);
  const lines: readonly (readonly [string, string])[] = [
    [HOME, "stays at home"],
    [TRAVELLER, "travels"],
    [LIGHT, "light that gets to you now"],
    [NOW, "what is “now” for you"],
  ];
  lines.forEach(([colour, text], i) => {
    const y = (236 + 16 * i) * size;
    ctx.fillStyle = colour;
    ctx.fillRect(x, y - 8 * size, 9 * size, 9 * size);
    ctx.fillStyle = "#c8d0e0";
    ctx.fillText(text, x + 14 * size, y);
  });
}
