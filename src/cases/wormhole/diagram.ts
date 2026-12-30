import { type Shape, type Ship, radius, trace } from "../../wormhole/geometry";
import { acrossPicture, fromCamera } from "../../math/picture";
import { legend, lookArrow, title } from "../../render/diagram";
import type { DiagramContext } from "../../shell/case";

type Vec3 = [number, number, number];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (u: Vec3, v: Vec3): Vec3 => [
  u[1] * v[2] - u[2] * v[1],
  u[2] * v[0] - u[0] * v[2],
  u[0] * v[1] - u[1] * v[0],
];

export interface WormholeDiagramState {
  shape: Shape;
  ship: Ship;
  /** The picture's height in radians. */
  fovY: number;
  /** The direction in the frame at rest of what the camera sees at v, which a view boost changes. */
  atRest: (v: Vec3) => Vec3;
  trail: readonly { l: number; n: Vec3 }[];
  /** The planet, if shown: its centre's ℓ, direction and radius. */
  object?: { l: number; m: Vec3; size: number };
}

/** Of rays that end in the lower sky, nowhere (they wind in the throat) and in the upper sky. */
const RAY_COLOURS = ["rgba(255,170,90,0.75)", "rgba(150,150,150,0.75)", "rgba(140,180,255,0.75)"];

/** The embedding height z(ℓ) = ∫ √(1 − r′²) dℓ of the equatorial slice, odd in ℓ. */
function embedding(s: Shape, lMax: number, samples = 200): { l: number; r: number; z: number }[] {
  const out = [{ l: 0, r: s.rho, z: 0 }];
  let z = 0;
  const h = lMax / samples;
  for (let i = 1; i <= samples; i++) {
    const l = i * h;
    const dr = radius(s, l - h / 2)[1];
    z += h * Math.sqrt(Math.max(0, 1 - dr * dr));
    out.push({ l, r: radius(s, l)[0], z });
  }
  return out;
}

/**
 * Two views of the plane through the throat that holds the ship and its view direction.
 * Top: the classic embedding diagram, the slice drawn as a funnel joining the two universes.
 * Bottom: each universe as a disc of circumferential radius, both bounded by the throat
 * circle, with the rays across the picture; a ray that crosses continues on the other
 * disc.
 */
export function drawWormholeDiagram(d: DiagramContext, st: WormholeDiagramState): void {
  const { ctx, width, height } = d;
  const s = st.shape;
  const { l: l0, n, axes } = st.ship;
  const forward: Vec3 = [-axes[2][0], -axes[2][1], -axes[2][2]];
  // The plane: n and the tangential part of the view (or of "up" when looking radially).
  const tangential = (v: Vec3): Vec3 => {
    const c = dot(v, n);
    return [v[0] - c * n[0], v[1] - c * n[1], v[2] - c * n[2]];
  };
  let t = tangential(forward);
  if (Math.hypot(...t) < 1e-3) t = tangential(axes[1]);
  const tl = Math.hypot(...t);
  t = [t[0] / tl, t[1] / tl, t[2] / tl];
  const alphaF = Math.atan2(dot(forward, t), dot(forward, n));

  title(ctx, "Embedding diagram and the rays in your view plane");

  // --- Top: the funnel.
  const r0 = radius(s, l0)[0];
  const rMax = Math.max(1.4 * r0, 4 * s.rho);
  const lMax = Math.max(Math.abs(l0) * 1.3, rMax);
  const prof = embedding(s, lMax);
  const top = { x: width / 2, y: 82, w: width - 40, h: 100 };
  const zMax = prof[prof.length - 1].z || 1;
  const sx = top.w / 2 / prof[prof.length - 1].r;
  const sz = top.h / 2 / zMax;
  ctx.strokeStyle = "#6c7ea8";
  for (const sign of [1, -1]) {
    ctx.beginPath();
    prof.forEach((p, i) => {
      const x = top.x + sign * p.r * sx;
      if (i === 0) ctx.moveTo(x, top.y);
      else ctx.lineTo(x, top.y - p.z * sz);
    });
    ctx.stroke();
    ctx.strokeStyle = "#a8743c";
    ctx.beginPath();
    prof.forEach((p, i) => {
      const x = top.x + sign * p.r * sx;
      if (i === 0) ctx.moveTo(x, top.y);
      else ctx.lineTo(x, top.y + p.z * sz);
    });
    ctx.stroke();
    ctx.strokeStyle = "#6c7ea8";
  }
  // The ship on the funnel's right-hand edge.
  const shipZ = (() => {
    const al = Math.abs(l0);
    let best = prof[0];
    for (const p of prof) if (Math.abs(p.l - al) < Math.abs(best.l - al)) best = p;
    return Math.sign(l0) * best.z;
  })();
  ctx.fillStyle = "#ff7a50";
  ctx.beginPath();
  ctx.arc(top.x + r0 * sx, top.y - shipZ * sz, 4, 0, 2 * Math.PI);
  ctx.fill();

  // --- Bottom: two discs, upper universe left, lower right.
  const R = Math.min(width / 4 - 10, (height - 175) / 2);
  // Too short a map for the discs (a small window): keep the funnel, skip the rest.
  if (R < 12) return;
  const cy = 165 + R;
  const centres: [number, number][] = [
    [width / 4, cy],
    [(3 * width) / 4, cy],
  ];
  // Circumferential radius → screen: the throat at a fixed inner circle, outward linearly.
  const inner = 0.22 * R;
  const toR = (r: number) => inner + ((R - inner) * (r - s.rho)) / (rMax - s.rho);
  const at = (l: number, phi: number): [number, number] | null => {
    const r = radius(s, l)[0];
    if (r > rMax) return null;
    const [cx, cyy] = centres[l >= 0 ? 0 : 1];
    const q = toR(r);
    // Angle measured from screen-up towards screen-right (the direction t).
    return [cx + q * Math.sin(phi), cyy - q * Math.cos(phi)];
  };
  centres.forEach(([cx, cyy], i) => {
    ctx.fillStyle = "#0b0f1a";
    ctx.strokeStyle = "#3a4660";
    ctx.beginPath();
    ctx.arc(cx, cyy, R, 0, 2 * Math.PI);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = "#c0c8d8";
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.arc(cx, cyy, inner, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#9aa6c0";
    ctx.font = "11px ui-sans-serif, system-ui";
    ctx.textAlign = "center";
    ctx.fillText(i === 0 ? "upper universe (ℓ > 0)" : "lower universe (ℓ < 0)", cx, cyy - R - 5);
  });

  // Rays across the picture, in the plane.
  for (const seen of acrossPicture(axes, cross(n, t), { fovY: st.fovY, aspect: d.aspect }, 17)) {
    const way = st.atRest(fromCamera(axes, seen));
    const a = Math.atan2(dot(way, t), dot(way, n));
    const sign = Math.sin(a) >= 0 ? 1 : -1;
    const res = trace(s, l0, Math.abs(Math.atan2(Math.sin(a), Math.cos(a))), {
      keepPath: true,
      scale: 0.03,
      maxSteps: 3000,
      stopAt: lMax + s.a + s.rho,
    });
    ctx.strokeStyle = RAY_COLOURS[res.side + 1];
    ctx.beginPath();
    let pen = false;
    let lastSide = Math.sign(l0) || 1;
    for (const y of res.path!) {
      const side = y.l >= 0 ? 1 : -1;
      const p = at(y.l, sign * y.phi);
      if (!p || side !== lastSide) {
        pen = false;
        lastSide = side;
        if (!p) continue;
      }
      if (!pen) ctx.moveTo(...p);
      else ctx.lineTo(...p);
      pen = true;
    }
    ctx.stroke();
  }

  // Trail and ship.
  ctx.strokeStyle = "rgba(255,122,80,0.5)";
  ctx.beginPath();
  let pen = false;
  let lastSide = 0;
  for (const p of st.trail) {
    const phi = Math.atan2(dot(p.n, t), dot(p.n, n));
    const q = at(p.l, phi);
    const side = p.l >= 0 ? 1 : -1;
    if (!q || side !== lastSide) pen = false;
    lastSide = side;
    if (!q) continue;
    if (!pen) ctx.moveTo(...q);
    else ctx.lineTo(...q);
    pen = true;
  }
  ctx.stroke();
  // The planet, at its angle in this plane (it may lie off the plane: drawn hollow then).
  if (st.object) {
    const o = st.object;
    const off = Math.abs(dot(o.m, cross(n, t)));
    const q = at(o.l, Math.atan2(dot(o.m, t), dot(o.m, n)));
    if (q) {
      ctx.beginPath();
      ctx.arc(...q, 5, 0, 2 * Math.PI);
      ctx.strokeStyle = "#7fd8c8";
      ctx.fillStyle = "#7fd8c8";
      if (off * radius(s, o.l)[0] < o.size) ctx.fill();
      else ctx.stroke();
    }
  }
  const ship = at(l0, 0);
  if (ship) {
    // Away from the throat is up. That is towards larger ℓ only in the upper universe.
    const out = (l0 >= 0 ? 1 : -1) * Math.cos(alphaF);
    lookArrow(ctx, ship, [Math.sin(alphaF), out], 22, "#ff7a50");
    ctx.fillStyle = "#ff7a50";
    ctx.beginPath();
    ctx.arc(...ship, 4, 0, 2 * Math.PI);
    ctx.fill();
  }
  legend(ctx, 10, height - 32, [
    ["rgba(140,180,255,0.9)", "rays that end in the upper sky"],
    ["rgba(255,170,90,0.9)", "rays that end in the lower sky"],
  ]);
  ctx.fillStyle = "#c8d0e0";
  ctx.textAlign = "right";
  ctx.fillText(`ℓ = ${l0.toFixed(2)}, r = ${r0.toFixed(2)}`, width - 10, height - 18);
}
