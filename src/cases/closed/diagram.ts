import { type Mat4, column, multiply, transformVec } from "../../math/mat4";
import { type SliceMap, flatSlice, hyperbolicSlice, sphericalSlice } from "../../math/slice-map";
import { type Vec4, vec4 } from "../../math/vec4";
import {
  IN_VIEW,
  clipToDiscs,
  discLayout,
  frame,
  legend,
  point,
  title,
  toScreen,
  viewFan,
} from "../../render/diagram";
import type { DiagramContext } from "../../shell/case";
import type { Copy, Quotient } from "../../quotient/quotients";

const RES = 72;

/**
 * The closed universe's diagram: the horizontal slice through you (right × forward), unfolded
 * into the cover. Each region is one copy of the fundamental domain, tinted by which copy it is
 * and darker the more walls lie between it and yours; where two colours meet is a glued wall.
 * Dots are your images, with the way each one faces. `ways` go across the picture as (right, ahead):
 * light from there comes straight through all copies, so the part in view is a wedge.
 */
export function drawClosedDiagram(
  d: DiagramContext,
  q: Quotient,
  camera: Mat4,
  copies: readonly Copy[],
  flatReach: number,
  ways: readonly (readonly [number, number])[],
): void {
  const { ctx, width } = d;
  const K = q.space.curvature;
  title(ctx, "Horizontal slice through you, unfolded: copies of the cell");
  const L = discLayout(0, 16, width, 250, K === 1 ? 2 : 1, 1);
  const p = column(camera, 3);
  const right = column(camera, 0);
  const fwd = column(camera, 2).map((x) => -x) as Vec4;
  const map: SliceMap =
    K === 1
      ? sphericalSlice(p, fwd, right)
      : K === 0
        ? flatSlice(p, fwd, right)
        : hyperbolicSlice(p, fwd, right);
  const scale = L.radius / flatReach;
  const layout = K === 0 ? { ...L, scale } : L;
  frame(ctx, layout, K === 0 ? -1 : K, K === 1 ? ["near half (from you)", "far half"] : [""]);

  // Unfold: sample the slice, carry each sample into the domain and note which copy it was in.
  for (let disc = 0; disc < layout.centres.length; disc++) {
    const img = ctx.createImageData(RES, RES);
    for (let j = 0; j < RES; j++) {
      for (let i = 0; i < RES; i++) {
        const x = (2 * (i + 0.5)) / RES - 1,
          y = 1 - (2 * (j + 0.5)) / RES;
        const r2 = x * x + y * y;
        if (r2 >= 1) continue;
        const pt = inverse(K, p, fwd, right, x, y, r2, disc, flatReach);
        const { key, walls } = locate(q, pt);
        const hue = ((key * 0.6180339887) % 1) * 360;
        const [rr, gg, bb] = hsl(hue, 0.45, 0.42 * Math.pow(0.8, walls));
        const o = 4 * (j * RES + i);
        img.data.set([rr, gg, bb, 255], o);
      }
    }
    const off = new OffscreenCanvas(RES, RES);
    off.getContext("2d")!.putImageData(img, 0, 0);
    const [cx, cy] = layout.centres[disc];
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, layout.radius, 0, 2 * Math.PI);
    ctx.clip();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      off,
      cx - layout.radius,
      cy - layout.radius,
      2 * layout.radius,
      2 * layout.radius,
    );
    ctx.restore();
  }

  // Your images in the copies: position and facing.
  ctx.save();
  clipToDiscs(ctx, layout, 1);
  for (const centre of layout.centres) viewFan(ctx, centre, ways, 1.05 * layout.radius);
  const fade = K === 0 ? flatReach * 0.25 : 0.5;
  for (const c of copies) {
    const g = multiply(c.g, camera);
    const pos = column(g, 3);
    const m = point(ctx, map, layout, pos, "#ff7a50", c.walls === 0 ? 4 : 3, fade);
    if (m.off > fade) continue;
    // A short tick along the image's forward.
    const ahead = q.space.translation(0, 0, K === 0 ? -flatReach * 0.06 : -0.12);
    const tip = map.map(column(multiply(g, ahead), 3));
    if (tip.disc !== m.disc) continue;
    const [x0, y0] = toScreen(m, layout, K);
    const [x1, y1] = toScreen(tip, layout, K);
    ctx.globalAlpha = Math.max(0, 1 - m.off / fade);
    ctx.strokeStyle = "#ffb08a";
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  legend(ctx, 10, 290, [
    [IN_VIEW, "in your picture"],
    ["#ff7a50", "you and your images (tick: facing); up = ahead"],
    ["#556070", "regions: copies of the cell, darker = more walls away"],
  ]);
}

/** The point of the space at map coordinates (x, y) of the given disc (inverse of the map). */
function inverse(
  K: number,
  p: Vec4,
  f: Vec4,
  n: Vec4,
  x: number,
  y: number,
  r2: number,
  disc: number,
  flatReach: number,
): Vec4 {
  const out = vec4();
  for (let k = 0; k < 4; k++) {
    if (K === 1) {
      const s = disc === 0 ? 1 : -1;
      out[k] = (s * (1 - r2) * p[k] + 2 * x * n[k] + 2 * y * f[k]) / (1 + r2);
    } else if (K === -1) {
      out[k] = ((1 + r2) * p[k] + 2 * x * n[k] + 2 * y * f[k]) / (1 - r2);
    } else {
      out[k] = p[k] + flatReach * (x * n[k] + y * f[k]);
    }
  }
  return out;
}

/** Carries a point into the domain by the face pairings; returns which copy it was in. */
export function locate(q: Quotient, pt: Vec4): { key: number; walls: number } {
  let x = pt;
  let walls = 0;
  // The copy is identified by where it sends a fixed test point.
  let probe = vec4(0.013, 0.021, 0.034, 1);
  for (let n = 0; n < 24; n++) {
    let worst = -1,
      value = 1e-12;
    for (let i = 0; i < q.faces.length; i++) {
      const nm = q.faces[i].normal;
      const v = nm[0] * x[0] + nm[1] * x[1] + nm[2] * x[2] + nm[3] * x[3];
      if (v > value) {
        value = v;
        worst = i;
      }
    }
    if (worst < 0) break;
    x = transformVec(q.faces[worst].pairing, x);
    probe = transformVec(q.faces[worst].pairing, probe);
    walls++;
  }
  // A hash (FNV-1a) of where that is.
  const key =
    probe.reduce((hash, x) => Math.imul(hash ^ Math.round(x * 1e4), 16777619), 0x811c9dc5) >>> 0;
  return { key, walls };
}

function hsl(h: number, s: number, l: number): [number, number, number] {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return [f(0), f(8), f(4)];
}
