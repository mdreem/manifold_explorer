import { type Mat4, column } from "../../math/mat4";
import { sphericalSlice } from "../../math/slice-map";
import { type Vec4, dot, normalize, orthogonalize, vec4 } from "../../math/vec4";
import {
  clipToDiscs,
  curve,
  discLayout,
  frame,
  legend,
  point,
  title,
  viewWedges,
} from "../../render/diagram";
import type { DiagramContext } from "../../shell/case";
import type { Walker } from "../../ground/ground";
import { type Vec3, type WallPose, cross, dot3 } from "../../ground/sphere-wall";

type Agent = Walker<WallPose>;

export interface WorldDiagramState {
  body: Mat4;
  camera: Mat4;
  player: WallPose;
  agents: readonly Agent[];
  agentPositions: readonly Vec4[];
  rho: number;
  fovY: number;
}

const C = vec4(0, 0, 0, 1);

/**
 * The S³ world's diagram: the vertical slice through you, your heading and the sphere's centre c
 * as a two-disc map (near half seen from you, far half beyond the equator), with the wall as a
 * circle, the people near the slice, and the view wedges of both passes; below, the wall as a
 * globe seen from above you, with everyone on it.
 */
export function drawWorldDiagram(d: DiagramContext, s: WorldDiagramState): void {
  const { ctx, width } = d;
  title(ctx, "Vertical slice through you and the centre c");
  const L = discLayout(0, 16, width, 230, 2);
  const p = column(s.body, 3);
  const forward = vec4(s.player.t[0], s.player.t[1], s.player.t[2], 0);
  const up = normalize(orthogonalize(C, p, forward));
  // Drawn up: towards c; drawn right: your heading.
  const map = sphericalSlice(p, up, forward);
  frame(ctx, L, 1, ["near half (from you)", "far half"]);
  ctx.save();
  clipToDiscs(ctx, L, 1);
  // The camera's view, tilted by its pitch, in the slice.
  const camFwd = column(s.camera, 2).map((x) => -x);
  const pitch = Math.atan2(dot(camFwd, up), dot(camFwd, forward));
  drawWedges(ctx, L, s.fovY / 2, Math.PI / 2 - pitch);
  // The wall: the circle at distance ρ from c in the slice.
  const U = vec4(s.player.u[0], s.player.u[1], s.player.u[2], 0);
  const wall: Vec4[] = [];
  for (let i = 0; i <= 256; i++) {
    const th = (2 * Math.PI * i) / 256;
    const dir = [0, 1, 2, 3].map((k) => Math.cos(th) * U[k] + Math.sin(th) * forward[k]);
    wall.push(
      vec4(
        ...([0, 1, 2, 3].map((k) => Math.cos(s.rho) * C[k] + Math.sin(s.rho) * dir[k]) as [
          number,
          number,
          number,
          number,
        ]),
      ),
    );
  }
  curve(ctx, map, L, wall, "#7fc47f", 2);
  for (let i = 0; i < s.agentPositions.length; i++)
    point(ctx, map, L, s.agentPositions[i], "#d0d8f0", 2.5, 0.25);
  point(ctx, map, L, C, "#ffd34d", 4);
  point(ctx, map, L, vec4(0, 0, 0, -1), "#c06060", 3);
  point(ctx, map, L, p, "#ff7a50", 4);
  ctx.restore();

  drawGlobe(ctx, 60, 292, 44, s);
  legend(ctx, 130, 268, [
    ["#ff7a50", "you"],
    ["#ffd34d", "centre c (sun), red: antipode −c"],
    ["#7fc47f", "the wall (ground)"],
    ["rgba(255,210,90,0.8)", "view, direct pass"],
    ["rgba(120,170,255,0.8)", "view, antipodal pass"],
  ]);
}

function drawWedges(
  ctx: CanvasRenderingContext2D,
  L: ReturnType<typeof discLayout>,
  half: number,
  dir: number,
): void {
  ctx.save();
  // Rotate each disc's wedges so "ahead" points along `dir` (radians clockwise from up).
  const shift = (cx: number, cy: number) => {
    ctx.translate(cx, cy);
    ctx.rotate(dir);
    ctx.translate(-cx, -cy);
  };
  const [n, f] = L.centres;
  ctx.save();
  shift(n[0], n[1]);
  viewWedges(ctx, { centres: [n], radius: L.radius, scale: L.scale }, half, false);
  ctx.restore();
  ctx.save();
  shift(f[0], f[1]);
  const fill = (style: string, a: number) => {
    ctx.fillStyle = style;
    ctx.beginPath();
    ctx.moveTo(f[0], f[1]);
    const a0 = -Math.PI / 2 + a - half;
    ctx.arc(f[0], f[1], L.radius, a0, a0 + 2 * half);
    ctx.closePath();
    ctx.fill();
  };
  fill("rgba(255, 210, 90, 0.16)", 0);
  fill("rgba(120, 170, 255, 0.16)", Math.PI);
  ctx.restore();
  ctx.save();
  shift(n[0], n[1]);
  ctx.fillStyle = "rgba(120, 170, 255, 0.16)";
  ctx.beginPath();
  ctx.moveTo(n[0], n[1]);
  const a0 = Math.PI / 2 - half;
  ctx.arc(n[0], n[1], L.radius, a0, a0 + 2 * half);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.restore();
}

/** The wall as a globe seen from outside, above you, heading up. */
function drawGlobe(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  s: WorldDiagramState,
): void {
  const u = s.player.u;
  const t = s.player.t;
  const right: Vec3 = cross(t, u);
  ctx.fillStyle = "#0e1a10";
  ctx.strokeStyle = "#4f7a4f";
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, 2 * Math.PI);
  ctx.fill();
  ctx.stroke();
  for (const a of s.agents) {
    const v = a.pose.u;
    const z = dot3(v, u);
    ctx.globalAlpha = z > 0 ? 0.95 : 0.25;
    ctx.fillStyle = "#d0d8f0";
    ctx.beginPath();
    ctx.arc(cx + r * dot3(v, right), cy - r * dot3(v, t), 1.8, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = "#ff7a50";
  ctx.beginPath();
  ctx.moveTo(cx, cy - 7);
  ctx.lineTo(cx - 4, cy + 4);
  ctx.lineTo(cx + 4, cy + 4);
  ctx.closePath();
  ctx.fill();
  ctx.font = "11px ui-sans-serif, system-ui";
  ctx.fillStyle = "#9aa6c0";
  ctx.textAlign = "center";
  ctx.fillText("the wall, from above", cx, cy + r + 13);
}
