import { type Mat4, transformVec } from "../../math/mat4";
import { type Vec4, vec4 } from "../../math/vec4";
import { legend, title } from "../../render/diagram";
import type { DiagramContext } from "../../shell/case";
import type { Scene } from "./scenes";

/**
 * The flight's diagram: all of S³ stereographically projected into R³ from the point opposite
 * the camera, so the camera sits at the origin looking down −z and its antipode is at infinity.
 * Great circles stay circles (or lines through the origin). The R³ picture is turned slowly
 * and drawn in perspective-free orthographic view; radii are compressed so the far half fits.
 */
export function drawFlightDiagram(
  d: DiagramContext,
  scene: Scene,
  view: Mat4,
  fovY: number,
  aspect: number,
  time: number,
): void {
  const { ctx, width, height } = d;
  title(ctx, "S³ projected into R³ from your antipode");
  const cx = width / 2,
    cy = height / 2 + 8;
  const scale = Math.min(width, height) * 0.3;
  const spin = 0.25 * time;
  const tilt = 0.35;
  const project = (q: Vec4): [number, number, number] | undefined => {
    const c = transformVec(view, q);
    const den = 1 + c[3];
    if (den < 1e-4) return undefined;
    let [x, y, z] = [c[0] / den, c[1] / den, c[2] / den];
    // Compress radii: |X| = tan(χ/2) grows without bound towards the antipode.
    const r = Math.hypot(x, y, z);
    const k = 1 / (1 + 0.35 * r);
    [x, y, z] = [x * k, y * k, z * k];
    // Turn about the camera's up axis, then tilt towards the viewer.
    const xs = Math.cos(spin) * x + Math.sin(spin) * z;
    const zs = -Math.sin(spin) * x + Math.cos(spin) * z;
    const ys = Math.cos(tilt) * y - Math.sin(tilt) * zs;
    const zt = Math.sin(tilt) * y + Math.cos(tilt) * zs;
    return [cx + scale * xs, cy - scale * ys, zt];
  };
  // The sphere at distance π/2 (|X| = 1): half of S³ lies inside it.
  const rEq = (1 / 1.35) * scale;
  ctx.strokeStyle = "#2c3650";
  ctx.setLineDash([3, 4]);
  ctx.beginPath();
  ctx.arc(cx, cy, rEq, 0, 2 * Math.PI);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.lineWidth = 1;
  for (const line of scene.lines ?? []) {
    ctx.strokeStyle = line.colour;
    ctx.globalAlpha = 0.75;
    ctx.beginPath();
    let pen = false;
    for (const q of line.points) {
      const s = project(q);
      if (!s) {
        pen = false;
        continue;
      }
      if (pen) ctx.lineTo(s[0], s[1]);
      else ctx.moveTo(s[0], s[1]);
      pen = true;
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 0.7;
  ctx.fillStyle = "#c8b89a";
  for (const q of scene.points ?? []) {
    const s = project(q);
    if (s) ctx.fillRect(s[0] - 1, s[1] - 1, 2, 2);
  }
  ctx.globalAlpha = 1;
  if (scene.lamp) {
    const s = project(scene.lamp);
    ctx.fillStyle = "#ffd34d";
    ctx.font = "11px ui-sans-serif, system-ui";
    ctx.fillText(s ? "lamp" : "lamp: at your antipode, at infinity here", 10, height - 10);
  }

  // The view frustum out to distance π/2.
  const tanY = Math.tan(fovY / 2),
    tanX = tanY * aspect;
  // You are in the middle: `project` puts the camera there.
  const o = [cx, cy];
  ctx.strokeStyle = "rgba(255,210,90,0.8)";
  for (const [sx, sy] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ]) {
    // A point at distance π/2 along the corner ray, in world coordinates.
    const dir = [sx * tanX, sy * tanY, -1];
    const n = Math.hypot(...dir);
    const inv = invert(view);
    const q = transformVec(inv, vec4(dir[0] / n, dir[1] / n, dir[2] / n, 0));
    const s = project(q);
    if (!s) continue;
    ctx.beginPath();
    ctx.moveTo(o[0], o[1]);
    ctx.lineTo(s[0], s[1]);
    ctx.stroke();
  }
  ctx.fillStyle = "#ff7a50";
  ctx.beginPath();
  ctx.arc(o[0], o[1], 4, 0, 2 * Math.PI);
  ctx.fill();
  legend(ctx, 10, height - 46, [
    ["#ff7a50", "you, view out to distance π/2"],
    ["#2c3650", "dashed: the points at distance π/2"],
  ]);
}

/** The inverse of an SO(4) view matrix is its transpose. */
function invert(m: Mat4): Mat4 {
  const r = new Float64Array(16);
  for (let c = 0; c < 4; c++) for (let row = 0; row < 4; row++) r[4 * row + c] = m[4 * c + row];
  return r;
}
