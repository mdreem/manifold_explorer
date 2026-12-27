import type { MapPoint, SliceMap } from "../math/slice-map";
import { runs } from "../math/slice-map";
import type { Vec4 } from "../math/vec4";

/**
 * Canvas2D helpers for the diagram insets: lay out the map's discs, draw sampled curves and
 * points through a SliceMap, and the camera's view wedges.
 */
export interface Layout {
  readonly centres: readonly [number, number][];
  readonly radius: number;
  /** Pixels per model unit for flat maps. */
  readonly scale: number;
}

export function discLayout(
  x: number,
  y: number,
  w: number,
  h: number,
  discs: 1 | 2,
  flatScale = 1,
): Layout {
  if (discs === 2) {
    const r = Math.max(1, Math.min(w / 4 - 8, h / 2 - 16));
    return {
      centres: [
        [x + w / 4, y + h / 2 + 6],
        [x + (3 * w) / 4, y + h / 2 + 6],
      ],
      radius: r,
      scale: r,
    };
  }
  const r = Math.max(1, Math.min(w, h) / 2 - 14);
  return { centres: [[x + w / 2, y + h / 2 + 6]], radius: r, scale: flatScale };
}

export function toScreen(m: MapPoint, L: Layout, curvature: number): [number, number] {
  const [cx, cy] = L.centres[Math.min(m.disc, L.centres.length - 1)];
  const s = curvature === 0 ? L.scale : L.radius;
  // x right, y ahead (up on screen).
  return [cx + m.x * s, cy - m.y * s];
}

export function frame(
  ctx: CanvasRenderingContext2D,
  L: Layout,
  curvature: number,
  labels: string[],
): void {
  ctx.save();
  ctx.strokeStyle = "#3a4660";
  ctx.fillStyle = "#0b0f1a";
  ctx.lineWidth = 1;
  L.centres.forEach(([cx, cy], i) => {
    if (curvature !== 0) {
      ctx.beginPath();
      ctx.arc(cx, cy, L.radius, 0, 2 * Math.PI);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = "#9aa6c0";
    ctx.font = "11px ui-sans-serif, system-ui";
    ctx.textAlign = "center";
    if (labels[i]) ctx.fillText(labels[i], cx, cy - L.radius - 5);
    ctx.fillStyle = "#0b0f1a";
  });
  ctx.restore();
}

export function clipToDiscs(ctx: CanvasRenderingContext2D, L: Layout, curvature: number): void {
  if (curvature === 0) return;
  ctx.beginPath();
  for (const [cx, cy] of L.centres) {
    ctx.moveTo(cx + L.radius, cy);
    ctx.arc(cx, cy, L.radius, 0, 2 * Math.PI);
  }
  ctx.clip();
}

/** A sampled curve on the space, split where it crosses between discs. */
export function curve(
  ctx: CanvasRenderingContext2D,
  map: SliceMap,
  L: Layout,
  points: readonly Vec4[],
  style: string,
  width = 1,
): void {
  const mapped = points.map((q) => map.map(q));
  ctx.strokeStyle = style;
  ctx.lineWidth = width;
  for (const run of runs(mapped)) {
    ctx.beginPath();
    run.forEach((m, i) => {
      const [x, y] = toScreen(m, L, map.curvature);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }
}

/** A point, fading with its distance `off` from the slice (fully gone at `fade`). */
export function point(
  ctx: CanvasRenderingContext2D,
  map: SliceMap,
  L: Layout,
  q: Vec4,
  style: string,
  r = 2.5,
  fade = Infinity,
): MapPoint {
  const m = map.map(q);
  const alpha = Math.max(0, 1 - m.off / fade);
  if (alpha <= 0) return m;
  const [x, y] = toScreen(m, L, map.curvature);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = style;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 2 * Math.PI);
  ctx.fill();
  ctx.globalAlpha = 1;
  return m;
}

/**
 * The view wedge of half-angle `half` around "ahead" in the two-disc S³ map: the direct pass
 * sees the near disc's forward wedge and the far disc's same-side wedge; the antipodal pass
 * continues through the far centre into the opposite wedge and back on the near disc's
 * backward wedge.
 */
export function viewWedges(
  ctx: CanvasRenderingContext2D,
  L: Layout,
  half: number,
  twoDiscs: boolean,
): void {
  const wedge = (cx: number, cy: number, dir: number, style: string) => {
    ctx.fillStyle = style;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    const a0 = -Math.PI / 2 + dir - half;
    ctx.arc(cx, cy, L.radius, a0, a0 + 2 * half);
    ctx.closePath();
    ctx.fill();
    // The antipodal wedge also gets a dashed edge, so it differs by more than colour.
    if (style === antipodal) {
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = "rgba(120, 170, 255, 0.6)";
      ctx.stroke();
      ctx.restore();
    }
  };
  const direct = "rgba(255, 210, 90, 0.16)";
  const antipodal = "rgba(120, 170, 255, 0.16)";
  const [n, f] = L.centres;
  wedge(n[0], n[1], 0, direct);
  if (twoDiscs && f) {
    wedge(f[0], f[1], 0, direct);
    wedge(f[0], f[1], Math.PI, antipodal);
    wedge(n[0], n[1], Math.PI, antipodal);
  }
}

export function legend(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  items: [string, string][],
): void {
  ctx.font = "12px ui-sans-serif, system-ui";
  ctx.textAlign = "left";
  items.forEach(([colour, text], i) => {
    if (/antipodal/.test(text)) {
      // Matches the dashed antipodal wedge: not told apart by colour alone.
      ctx.save();
      ctx.setLineDash([2, 2]);
      ctx.strokeStyle = colour;
      ctx.strokeRect(x + 0.5, y + i * 14 - 7.5, 8, 8);
      ctx.restore();
    } else {
      ctx.fillStyle = colour;
      ctx.fillRect(x, y + i * 14 - 8, 9, 9);
    }
    ctx.fillStyle = "#c8d0e0";
    ctx.fillText(text, x + 14, y + i * 14);
  });
}

export function title(ctx: CanvasRenderingContext2D, text: string, x = 8, y = 15): void {
  ctx.font = "12px ui-sans-serif, system-ui";
  ctx.textAlign = "left";
  ctx.fillStyle = "#e4e8f0";
  ctx.fillText(text, x, y);
}
