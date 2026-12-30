import { flowHeight } from "../../bh/flow";
import { JET_P } from "../../bh/jet";
import {
  type State,
  field,
  horizon,
  isco,
  photonOrbit,
  radius,
  rk4,
  velocity,
} from "../../bh/kerr";
import { type RayPath, rayPath } from "../../bh/ray-path";
import { acrossPicture } from "../../math/picture";
import { legend, lookArrow, title } from "../../render/diagram";
import type { DiagramContext } from "../../shell/case";

/** How far out the thick flow is drawn (M). */
const FLOW_DRAWN = 30;
const JET_COLOUR = "rgba(150,200,255,0.9)";
const SHIP = "#ff7a50";
/** Light rays across the picture, by where they come from. */
const RAYS = 25;
const RAY_COLOURS: Record<RayPath["end"], string> = {
  sky: "rgba(205,210,220,0.55)",
  disc: "rgba(255,170,80,0.65)",
  star: "rgba(200,160,112,0.8)",
  hole: "rgba(190,90,200,0.8)",
};

type Vec3 = [number, number, number];

export interface BhDiagramState {
  a: number;
  state: State;
  /** The ship's axes (right, up, back) as coordinate 3-vectors. */
  axes: readonly [Vec3, Vec3, Vec3];
  /** The camera's tetrad, which a view boost changes. */
  camera: readonly ArrayLike<number>[];
  /** The picture's height in radians. */
  fovY: number;
  bending: boolean;
  falling: boolean;
  trail: readonly Vec3[];
  disc: boolean;
  discIn: number;
  discOut: number;
  /** The thick flow takes the thin disc's place. */
  flow: boolean;
  star: number; // star radius, 0 for a hole
  jets: boolean;
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: Vec3, b: Vec3, s: number): Vec3 => [
  a[0] - s * b[0],
  a[1] - s * b[1],
  a[2] - s * b[2],
];
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/**
 * Where a surface of constant Boyer–Lindquist radius R(cos θ) lies along the direction d, in
 * Kerr–Schild Cartesian coordinates: solves r(ρ·d) = R(z/r) for ρ by fixed-point iteration.
 */
function along(a: number, d: Vec3, R: (cosTheta: number) => number): number {
  let rho = R(d[2]);
  for (let i = 0; i < 8; i++) {
    const r = radius(a, rho * d[0], rho * d[1], rho * d[2]);
    const target = R((rho * d[2]) / r);
    rho *= target / r;
  }
  return rho;
}

/** The part of `dir` at right angles to the unit vector `ex`, or undefined if it points along it. */
function across(dir: Vec3, ex: Vec3): Vec3 | undefined {
  const d = unit(dir);
  const part = sub(d, ex, dot(d, ex));
  // Links are rounded: what is left of a direction along ex says nothing.
  return Math.hypot(...part) > 1e-3 ? unit(part) : undefined;
}

/**
 * The black hole's diagram: the plane through the hole that holds the ship and its velocity (or
 * its view direction while hovering or falling straight in), in Kerr–Schild x, y, z. Horizon, ergosphere, photon orbit,
 * ISCO, the disc where the plane cuts it, the ship's trail, its predicted free fall, and the light
 * that arrives across the picture. Rays that leave the plane are shown from above it.
 */
export function drawBhDiagram(d: DiagramContext, s: BhDiagramState): void {
  const { ctx, width, height } = d;
  const a = s.a;
  const pos: Vec3 = [s.state[1], s.state[2], s.state[3]];
  const ex = unit(pos);
  const forward = s.axes[2].map((c) => -c) as Vec3;
  // The second axis: the ship's motion, or else its view, with the radial part removed. If the ship
  // looks straight in or out, its up is at right angles to that.
  const [, vx, vy, vz] = velocity(a, s.state);
  const orbit = s.falling ? across([vx, vy, vz], ex) : undefined;
  const ey = orbit ?? across(forward, ex) ?? across(s.axes[1], ex)!;
  title(
    ctx,
    orbit ? "Orbital plane (Kerr–Schild x, y, z)" : "Plane of you, your view and the hole",
  );
  const far = Math.hypot(...pos);
  // Distances are Boyer–Lindquist r, as in the rest of the app. In these coordinates a circle of radius r
  // round the equator is √(r² + a²) wide.
  const wide = (r: number): number => Math.hypot(r, a);
  const rShip = field(a, ...pos).r;
  const extent = Math.max(1.25 * far, s.disc ? 1.1 * s.discOut : 0, 12);
  const cx = width / 2,
    cy = height / 2 + 4;
  const scale = (Math.min(width, height) / 2 - 14) / extent;
  const toScreen = (p: Vec3): [number, number] => [
    cx + scale * dot(p, ex),
    cy - scale * dot(p, ey),
  ];
  const inPlane = (u: number, v: number): Vec3 => [
    u * ex[0] + v * ey[0],
    u * ex[1] + v * ey[1],
    u * ex[2] + v * ey[2],
  ];
  const surface = (R: (c: number) => number, style: string, fill?: string, dash?: number[]) => {
    ctx.beginPath();
    for (let i = 0; i <= 180; i++) {
      const t = (2 * Math.PI * i) / 180;
      const dd = inPlane(Math.cos(t), Math.sin(t));
      const rho = along(a, dd, R);
      const [x, y] = toScreen([rho * dd[0], rho * dd[1], rho * dd[2]]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    ctx.setLineDash(dash ?? []);
    ctx.strokeStyle = style;
    ctx.stroke();
    ctx.setLineDash([]);
  };

  if (s.flow) {
    // The thick flow: as far from the equator as its gas is on average.
    const glow = "rgba(255, 170, 80, 0.3)";
    const upright = [ex, ey].map((e) => e[2]) as [number, number];
    ctx.fillStyle = glow;
    if (Math.hypot(...upright) < 0.05) {
      ctx.beginPath();
      ctx.arc(cx, cy, wide(FLOW_DRAWN) * scale, 0, 2 * Math.PI);
      ctx.fill();
    } else {
      const line = unit([-upright[1], upright[0], 0]);
      const level = inPlane(line[0], line[1]);
      const up = inPlane(-line[1], line[0]);
      for (const side of [1, -1]) {
        ctx.beginPath();
        for (let i = -40; i <= 40; i++) {
          const r = horizon(a) + ((FLOW_DRAWN - horizon(a)) * Math.abs(i)) / 40;
          const angle = Math.sign(i) * Math.min(flowHeight(r) / Math.hypot(...upright), 1.5);
          const [along, off] = [side * wide(r) * Math.cos(angle), r * Math.sin(angle)];
          ctx.lineTo(...toScreen(level.map((c, n) => along * c + off * up[n]) as Vec3));
        }
        ctx.fill();
      }
    }
  }
  // The disc: where this plane meets the equatorial plane z = 0.
  if (s.disc) {
    const n = unit([
      ex[1] * ey[2] - ex[2] * ey[1],
      ex[2] * ey[0] - ex[0] * ey[2],
      ex[0] * ey[1] - ex[1] * ey[0],
    ]);
    ctx.strokeStyle = "rgba(255, 170, 80, 0.9)";
    ctx.lineWidth = 4;
    if (Math.abs(n[2]) > 0.999) {
      // The plane is the equator: the disc is an annulus.
      for (const r of [s.discIn, s.discOut]) {
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, wide(r) * scale, 0, 2 * Math.PI);
        ctx.stroke();
      }
    } else {
      const line = unit([n[1], -n[0], 0]); // in both planes
      for (const sgn of [1, -1]) {
        const [x0, y0] = toScreen(line.map((c) => sgn * c * wide(s.discIn)) as Vec3);
        const [x1, y1] = toScreen(line.map((c) => sgn * c * wide(s.discOut)) as Vec3);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
    }
    ctx.lineWidth = 1;
  }
  if (s.star > 0) {
    surface(() => s.star, "#c8a070", "#5a4630");
  } else {
    // Ergosphere: r = M + √(M² − a² cos²θ); horizon: r = r₊.
    if (a > 0) surface((c) => 1 + Math.sqrt(1 - a * a * c * c), "#7060a0", "rgba(80,60,140,0.25)");
    surface(() => horizon(a), "#555", "#000");
  }
  if (s.jets) {
    // The jets' walls, r₊ (1 − |cos θ|)^(−1/p), as far as the map reaches.
    const wall = (c: number) => horizon(a) * Math.pow(Math.max(1 - Math.abs(c), 1e-9), -1 / JET_P);
    ctx.strokeStyle = JET_COLOUR;
    ctx.beginPath();
    let drawing = false;
    for (let i = 0; i <= 720; i++) {
      const t = (2 * Math.PI * i) / 720;
      const dd = inPlane(Math.cos(t), Math.sin(t));
      const near = wall(dd[2]) < 1.5 * extent;
      if (near) {
        const rho = along(a, dd, wall);
        const p = toScreen([rho * dd[0], rho * dd[1], rho * dd[2]]);
        if (drawing) ctx.lineTo(...p);
        else ctx.moveTo(...p);
      }
      drawing = near;
    }
    ctx.stroke();
  }
  surface(() => photonOrbit(a), "#e0e0e0", undefined, [2, 3]);
  surface(() => isco(a), "#7fc47f", undefined, [5, 4]);

  // The light that arrives across the picture, followed back to where it comes from.
  const normal: Vec3 = [
    ex[1] * ey[2] - ex[2] * ey[1],
    ex[2] * ey[0] - ex[0] * ey[2],
    ex[0] * ey[1] - ex[1] * ey[0],
  ];
  const around = {
    ...{ a, star: s.star, bending: s.bending },
    disc: s.disc ? ([s.discIn, s.discOut] as const) : undefined,
  };
  const [e0, ...legs] = s.camera;
  for (const way of acrossPicture(s.axes, normal, { fovY: s.fovY, aspect: d.aspect }, RAYS)) {
    const k = [0, 1, 2, 3].map((i) => legs.reduce((sum, e, j) => sum + way[j] * e[i], -e0[i]));
    const ray = rayPath(around, pos, k, 1.5 * extent);
    ctx.strokeStyle = RAY_COLOURS[ray.end];
    ctx.beginPath();
    for (const p of ray.points) ctx.lineTo(...toScreen(p));
    ctx.stroke();
  }

  // Trail and predicted free fall.
  ctx.strokeStyle = "rgba(120,170,255,0.8)";
  ctx.beginPath();
  s.trail.forEach((p, i) => {
    const [x, y] = toScreen(p);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
  if (s.falling) {
    let st = s.state;
    const rStop = s.star > 0 ? s.star : horizon(a) * 1.01;
    ctx.strokeStyle = "rgba(255,210,90,0.8)";
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(...toScreen(pos));
    for (let i = 0; i < 600; i++) {
      const r = field(a, st[1], st[2], st[3]).r;
      if (r < rStop || r > 3 * extent) break;
      st = rk4(a, st, Math.min(0.5, 0.05 * r));
      ctx.lineTo(...toScreen([st[1], st[2], st[3]]));
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }
  lookArrow(ctx, toScreen(pos), [dot(forward, ex), dot(forward, ey)], 26, SHIP);
  ctx.fillStyle = SHIP;
  ctx.beginPath();
  ctx.arc(...toScreen(pos), 4, 0, 2 * Math.PI);
  ctx.fill();
  legend(ctx, width - 150, height - (s.star > 0 || s.disc ? 32 : 18), [
    [RAY_COLOURS.sky, "your view: light of stars"],
    ...(s.star > 0 ? ([[RAY_COLOURS.star, "from the star"]] as [string, string][]) : []),
    ...(s.disc ? ([[RAY_COLOURS.disc, "from the disc"]] as [string, string][]) : []),
    ...(s.star > 0 ? [] : ([[RAY_COLOURS.hole, "dark: from the hole"]] as [string, string][])),
  ]);
  legend(ctx, 10, height - (s.jets ? 74 : 60), [
    [SHIP, `ship, r = ${rShip.toFixed(1)} M, and where it looks`],
    ["#e0e0e0", "photon orbit (prograde, equator)"],
    ["#7fc47f", "ISCO"],
    ["rgba(255,210,90,0.8)", "free fall from here"],
    ["rgba(255,170,80,0.9)", "disc"],
    ...(s.jets ? [[JET_COLOUR, "jets"] as [string, string]] : []),
  ]);
}
