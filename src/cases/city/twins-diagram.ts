import { clockText } from "../../city/clock";
import { homeByTraveller } from "../../relativity/round-trip";
import type { DiagramContext } from "../../shell/case";
import type { CityKnobs } from "./knobs";
import type { Twins } from "./twins";

const HOME = "#ffb454";
const TRAVELLER = "#7fd0ff";
const LIGHT = "#fff27a";
const NOW = "#c79bff";
const PALE = "#9aa6c0";
const RED = "#e8836b";
const BLUE = "#8fb3ff";

type Point = readonly [away: number, home: number];

/**
 * The map of the twins' trip. It can show the clocks alone, the ways through space and time as well (a
 * Minkowski diagram), what is "now" for you on top, or how fast each twin saw the other's clock go.
 *
 * In the diagram time by the clocks at home goes up and distance from home to the right, in seconds and
 * light-seconds of the same length, so light goes at 45°. Beside it are the clocks as whichever twin
 * you are has them.
 */
export function drawTrip(d: DiagramContext, twins: Twins, show: CityKnobs["tripMap"]): void {
  const { ctx, width, height } = d;
  ctx.save();
  ctx.lineCap = "round";
  if (show === "clocks") drawClocksAlone(d, twins);
  else if (show === "seen") drawSights(d, twins);
  else {
    const size = Math.max(0.8, Math.min(1.7, height / 340, width / 440));
    const right = Math.min(205 * size, 0.5 * width);
    drawWays(ctx, width - right, height, size, twins, show === "now");
    drawClocks(ctx, width - right, height, size, twins, show === "now");
  }
  ctx.restore();
}

/** The two clocks as large as they fit, side by side or one above the other. */
function drawClocksAlone({ ctx, width, height }: DiagramContext, twins: Twins): void {
  const { own, seen } = twins.readings();
  const { colours, pace } = lookOf(twins);
  const beside = width > 1.7 * height;
  const [w, h] = beside ? [width / 2, height] : [width, height / 2];
  const size = Math.min(w / 180, h / 130);
  const clocks = [
    ["Your clock", own, colours.own, ""],
    ["Your twin's, as you see it", seen, colours.other, pace && `${pace} your pace`],
  ] as const;
  clocks.forEach(([label, value, colour, note], i) => {
    const [x, y] = beside ? [i * w, 0] : [0, i * h];
    const middle = x + w / 2;
    ctx.textAlign = "center";
    ctx.fillStyle = "#c8d0e0";
    ctx.font = font(size, 12.5);
    ctx.fillText(label, middle, y + h / 2 - 34 * size);
    ctx.fillStyle = colour;
    ctx.font = font(size, 52, "600");
    ctx.fillText(clockText(value), middle, y + h / 2 + 18 * size);
    ctx.font = font(size, 13);
    ctx.fillText(note, middle, y + h / 2 + 42 * size);
  });
}

/** How fast each twin saw the other's clock go: a bar for each twin, as long as they lived through. */
function drawSights({ ctx, width, height }: DiagramContext, twins: Twins): void {
  const sights = twins.sights();
  const size = Math.max(0.75, Math.min(1.7, height / 250, width / 420));
  const left = 12 * size;
  const scale = (width - 2 * left) / twins.trip.home;
  const rows = [
    ["travel", "The traveller saw the clock at home go", TRAVELLER],
    ["home", "The twin at home saw the traveller's clock go", HOME],
  ] as const;
  const round = (x: number): string => String(Math.round(x));
  rows.forEach(([seat, title, colour], i) => {
    const y = ((i + 0.5) * height) / 2 - 42 * size;
    ctx.textAlign = "left";
    ctx.font = font(size, 12);
    ctx.fillStyle = colour;
    ctx.fillText(title, left, y + 12 * size);
    let x = left;
    sights[seat].forEach(({ lasts }, part) => {
      const w = lasts * scale;
      ctx.fillStyle = part ? BLUE : RED;
      ctx.fillRect(x, y + 20 * size, w - 2, 24 * size);
      ctx.fillStyle = "#0a0d16";
      ctx.textAlign = "center";
      ctx.font = font(size, 12, "600");
      ctx.fillText(part ? "fast" : "slow", x + w / 2, y + 36 * size);
      ctx.fillStyle = "#c8d0e0";
      ctx.font = font(size, 11);
      ctx.fillText(`${round(lasts)} s`, x + w / 2, y + 57 * size);
      x += w;
    });
    const [slow, fast] = sights[seat].map((p) => round(p.shows));
    ctx.textAlign = "left";
    ctx.font = font(size, 12);
    ctx.fillStyle = "#e6ecfa";
    const all = round(sights[seat].reduce((sum, p) => sum + p.shows, 0));
    ctx.fillText(`Seconds seen to pass: ${slow} + ${fast} = ${all}`, left, y + 76 * size);
  });
}

/** The colours of both clocks, and how fast the other one is seen to go against yours. */
function lookOf(twins: Twins) {
  const travelling = twins.seat === "travel";
  const { trip } = twins;
  const under = twins.home > 0 && twins.home < trip.home;
  const speed = travelling ? twins.traveller.speed : twins.car().moment.speed;
  // While the speed changes, so does the pace: a number would only flicker.
  const even = Math.abs(speed) > trip.speed - 1e-6;
  const doppler = Math.sqrt((1 - speed) / (1 + speed));
  return {
    colours: travelling ? { own: TRAVELLER, other: HOME } : { own: HOME, other: TRAVELLER },
    pace: under && even ? `×${doppler.toFixed(2)}` : "",
  };
}

const font = (size: number, px: number, weight = ""): string =>
  `${weight} ${px * size}px ui-sans-serif, system-ui`;

function drawWays(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  size: number,
  twins: Twins,
  withNow: boolean,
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
      if (withNow) line([[0, homeByTraveller(m)], you], NOW, 2, [5 * size, 5 * size]); // prettier-ignore
      // It comes from the clock, which stands a little behind the start.
      const behind = twins.clockBehind;
      const sent = m.home - m.away - behind;
      line([[-behind, sent], you], LIGHT, 2); // prettier-ignore
      dot([-behind, sent], LIGHT, 2.6);
      dot(you, "#ffffff", 5);
    } else {
      const seen = twins.car().moment;
      const you: Point = [0, twins.home];
      if (withNow) line([you, [m.away, m.home]], NOW, 2, [5 * size, 5 * size]);
      line([[seen.away, seen.home], you], LIGHT, 2);
      dot(you, "#ffffff", 5);
    }
  }
}

function drawClocks(
  ctx: CanvasRenderingContext2D,
  x: number,
  height: number,
  size: number,
  twins: Twins,
  withNow: boolean,
): void {
  const { own, seen, reckoned } = twins.readings();
  const { colours, pace } = lookOf(twins);
  const travelling = twins.seat === "travel";
  const { trip } = twins;
  const { speed: v, away } = twins.traveller;
  const under = twins.home > 0 && twins.home < trip.home;
  const turning = travelling && away > trip.turn.away / 2 && Math.abs(v) < trip.speed - 1e-6;
  // Where the map is low, the clocks move together and the key below them is left out.
  const step = Math.min(64 * size, (height - 6 * size) / (withNow ? 3 : 2));

  const row = (
    i: number,
    label: string,
    mark: string | undefined,
    value: number,
    colour: string,
    rate: string,
  ): void => {
    const y = i * step + Math.min(36 * size, step - 40 * size);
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
  row(0, "Your clock", undefined, own, colours.own, "");
  row(1, "Your twin's, as you see it", LIGHT, seen, colours.other, pace);
  if (withNow) {
    const even = under ? `×${Math.sqrt(1 - v * v).toFixed(2)}` : "";
    const rate = turning ? "leaps ahead" : even;
    row(2, "Your twin's “now”, for you", NOW, reckoned, colours.other, rate);
  }

  ctx.font = font(size, 11);
  const lines: (readonly [string, string])[] = [
    [HOME, "stays at home"],
    [TRAVELLER, "travels"],
    [LIGHT, "light that gets to you now"],
  ];
  if (withNow) lines.push([NOW, "what is “now” for you"]);
  const top = (withNow ? 236 : 172) * size;
  if (top + 16 * lines.length * size > height) return;
  lines.forEach(([colour, text], i) => {
    const y = top + 16 * i * size;
    ctx.fillStyle = colour;
    ctx.fillRect(x, y - 8 * size, 9 * size, 9 * size);
    ctx.fillStyle = "#c8d0e0";
    ctx.fillText(text, x + 14 * size, y);
  });
}
