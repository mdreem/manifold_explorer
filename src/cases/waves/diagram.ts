import { acrossPicture, fromCamera } from "../../math/picture";
import { IN_VIEW, legend, title, viewFan } from "../../render/diagram";
import type { DiagramContext } from "../../shell/case";
import { hole, massLeft, timeAtTurns } from "../../waves/merger";
import { unitSeconds } from "../../waves/units";
import type { WaveSim } from "./sim";

const PLUS = "#ffb14a";
const CROSS = "#6fa8ff";
const HOLE = "#e8ecf5";
const YOU = "#ff7a50";
const PATH = "rgba(150,165,200,0.45)";
/** The curves end here, in units of the holes' mass after the strongest wave. */
const END = 80;
const POINTS = 260;

type Point = [number, number];

function line(ctx: CanvasRenderingContext2D, points: readonly Point[], colour: string): void {
  ctx.strokeStyle = colour;
  ctx.beginPath();
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(...p) : ctx.lineTo(...p)));
  ctx.stroke();
}

/** The holes from above, with the way that they have come. */
function drawOrbit(ctx: CanvasRenderingContext2D, [x, y]: Point, radius: number, t: number): void {
  const first = Math.hypot(...hole(t - 60).at);
  // The scale follows the holes, but stays wide enough for the last one.
  const scale = (0.8 * radius) / Math.max(first, 1.6);
  const place = ([a, b]: readonly [number, number], sign: number): Point => [
    x + sign * scale * a,
    y - sign * scale * b,
  ];
  ctx.lineWidth = 1;
  for (const sign of [1, -1])
    line(
      ctx,
      Array.from({ length: 80 }, (_, i) => place(hole(t - 60 + (60 * i) / 79).at, sign)),
      PATH,
    );
  // The horizon of each: M/4 for half the mass, in the coordinates of medium.ts.
  const size = Math.max((scale * massLeft(t)) / 4, 2.5);
  ctx.fillStyle = "#000";
  ctx.strokeStyle = HOLE;
  for (const sign of [1, -1]) {
    ctx.beginPath();
    ctx.arc(...place(hole(t).at, sign), size, 0, 2 * Math.PI);
    ctx.fill();
    ctx.stroke();
  }
}

/** The holes from above, and the wave that passes you: what has been, and faintly what is to come. */
export function drawWaveDiagram(
  { ctx, width, height, aspect }: DiagramContext,
  sim: WaveSim,
): void {
  const { time, k } = sim;
  title(ctx, "The holes from above, and the wave that passes you");
  const top = 24;
  const middle = top + 0.46 * (height - top - 40);
  const centre: Point = [width / 2, (top + middle) / 2];
  const radius = (middle - top) / 2;
  drawOrbit(ctx, centre, radius, time);
  // You, in the right direction but far too close, and the part of the directions in the picture.
  const far = Math.hypot(...sim.at);
  const you: Point = [
    centre[0] + (0.95 * radius * sim.at[0]) / far,
    centre[1] - (0.95 * radius * sim.at[1]) / far,
  ];
  const lens = { fovY: (k.fov * Math.PI) / 180, aspect };
  const ways = acrossPicture(sim.axes, [0, 0, 1], lens, 17).map((d): Point => {
    const [x, y] = fromCamera(sim.axes, d);
    return [x, y];
  });
  viewFan(ctx, you, ways, 0.4 * radius);
  ctx.fillStyle = YOU;
  ctx.beginPath();
  ctx.arc(...you, 3.5, 0, 2 * Math.PI);
  ctx.fill();

  const first = Math.min(timeAtTurns(k.turns), time);
  const last = Math.max(END, time);
  const left = 10;
  const right = width - 10;
  const bottom = height - 38;
  const zero = (middle + bottom) / 2;
  const at = (t: number) => left + ((right - left) * (t - first)) / (last - first);
  const times = Array.from(
    { length: POINTS },
    (_, i) => first + ((last - first) * i) / (POINTS - 1),
  );
  const waves = times.map((t) => sim.strainAt(t));
  const most = Math.max(...waves.flat().map(Math.abs), 1e-9);
  const tall = (bottom - middle) / 2 - 4;

  ctx.lineWidth = 1;
  line(ctx, [[left, zero], [right, zero]], "#2c3a55"); // prettier-ignore
  ([CROSS, PLUS] as const).forEach((colour, i) => {
    const part = 1 - i;
    const curve = waves.map((h, j): Point => [at(times[j]), zero - (tall * h[part]) / most]);
    ctx.globalAlpha = 0.3;
    line(ctx, curve, colour);
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1.5;
    line(
      ctx,
      curve.filter((_, j) => times[j] <= time),
      colour,
    );
    ctx.lineWidth = 1;
  });
  line(ctx, [[at(time), middle], [at(time), bottom]], YOU); // prettier-ignore

  const minutes = ((last - first) * unitSeconds(sim.suns)) / 60;
  legend(ctx, 10, height - 20, [
    [PLUS, "stretched up and down"],
    [CROSS, "stretched aslant"],
  ]);
  legend(ctx, width / 2 - 30, height - 20, [
    [YOU, "you, not to scale"],
    [IN_VIEW, "your view"],
  ]);
  ctx.textAlign = "right";
  ctx.fillText(`±${(100 * most).toFixed(2)} %`, right, height - 20);
  ctx.fillText(`${minutes.toFixed(minutes < 3 ? 1 : 0)} min`, right, height - 6);
  ctx.textAlign = "left";
}
