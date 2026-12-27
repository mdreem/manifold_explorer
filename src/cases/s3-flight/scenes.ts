import { seeded } from "../../math/random";
import {
  MATERIAL_EMISSIVE,
  MATERIAL_GRID,
  MATERIAL_LIT,
  InstanceWriter,
} from "../../render/curved/instances";
import { hsv } from "../../render/colour";
import { type Mat4, fromColumns, identity } from "../../math/mat4";
import { QI, QJ, QK, qconj, qmul, rotationBetween } from "../../math/quat";
import * as S3 from "../../math/s3";
import {
  type Vec4,
  completeBasis,
  cross3,
  dot,
  normalize,
  orthogonalize,
  scale,
  vec4,
} from "../../math/vec4";
import {
  type MeshData,
  arcTube,
  curveTube,
  rock,
  sphere,
  torus,
} from "../../render/curved/mesh-data";
import { polytopes } from "./polytopes";

export interface SceneObject {
  /** Stands in for the scene's boulders: not drawn where those are. */
  readonly simple?: boolean;
  readonly mesh: MeshData;
  readonly instances: Float32Array;
}

export interface Boulder {
  readonly frame: Mat4;
  readonly tint: readonly [number, number, number];
  /** Radius (rad). */
  readonly size: number;
}

export interface Scene {
  readonly objects: SceneObject[];
  /** Rocks that drift in the scene. They are among the objects too, in a simpler shape. */
  readonly boulders?: readonly Boulder[];
  /** Where the ship starts: a frame (right, up, back, position). */
  readonly start: S3.S3Isometry;
  /** For the diagram: curves (sampled on S³) and loose points that outline the scene. */
  readonly lines?: { points: Vec4[]; colour: string }[];
  readonly points?: Vec4[];
  /** World position of a point lamp, if the scene has one. */
  readonly lamp?: Vec4;
}

export interface SceneParams {
  /** All lengths are angles on the unit sphere (metres divided by R). */
  readonly rodRadius: number;
  readonly knotP: number;
  readonly knotQ: number;
  readonly hopfRings: number;
  readonly hopfFibres: number;
  readonly dustCount: number;
  readonly dustSize: number;
}

export const SCENES = {
  "8-cell (tesseract)": "8-cell",
  "16-cell": "16-cell",
  "24-cell": "24-cell",
  "120-cell": "120-cell",
  "600-cell": "600-cell",
  "Hopf fibration": "hopf",
  "Clifford torus + knot": "clifford",
  "Dust field": "dust",
  "Antipodal lamp": "lamp",
} as const;
export type SceneId = (typeof SCENES)[keyof typeof SCENES];

/** The rotation with the columns b, c and p behind one that makes it a rotation and no mirror image. */
function turned(b: Vec4, c: Vec4, p: Vec4): Mat4 {
  return fromColumns(scale(cross3(b, c, p), -1), b, c, p);
}

/** Any isometry taking the origin e_w to p (for round objects orientation does not matter). */
export function frameAt(p: Vec4): Mat4 {
  const [pp, , b, c] = completeBasis(normalize(p));
  return turned(b, c, pp);
}

/** Isometry mapping the canonical arc (e_w towards e_x) onto the great-circle arc a → b. */
export function arcFrame(a: Vec4, b: Vec4): Mat4 {
  const n = normalize(orthogonalize(b, a));
  const [, , e1] = completeBasis(a, n);
  // (n, e1, e2) in the order of `turned`: turning (e1, e2, n) round keeps the handedness.
  const e2 = scale(cross3(n, e1, a), -1);
  return fromColumns(n, e1, e2, a);
}

function gaussian(rnd: () => number): number {
  return Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
}

function randomPoint(rnd: () => number): Vec4 {
  return normalize(vec4(gaussian(rnd), gaussian(rnd), gaussian(rnd), gaussian(rnd)));
}

function randomFrame(rnd: () => number): Mat4 {
  const p = randomPoint(rnd);
  const [, , b, c] = completeBasis(p, normalize(orthogonalize(randomPoint(rnd), p)));
  return turned(b, c, p);
}

function polytopeScene(id: keyof typeof polytopes, p: SceneParams): Scene {
  const poly = polytopes[id]();
  const arc = Math.acos(dot(poly.vertices[poly.edges[0][0]], poly.vertices[poly.edges[0][1]]));
  const segments = Math.max(6, Math.ceil(arc / 0.035));
  const rods = new InstanceWriter();
  const lines: { points: Vec4[]; colour: string }[] = [];
  for (const [i, j] of poly.edges) {
    const a = poly.vertices[i];
    const b = poly.vertices[j];
    const mid = normalize(vec4(a[0] + b[0], a[1] + b[1], a[2] + b[2], a[3] + b[3]));
    const hue = (Math.atan2(mid[1], mid[0]) / (2 * Math.PI) + 1) % 1;
    const colour = hsv(hue, 0.45, 0.95);
    rods.push(arcFrame(a, b), colour, MATERIAL_LIT);
    lines.push({ points: arcPoints(a, b, 8), colour: css(colour) });
  }
  const balls = new InstanceWriter();
  for (const v of poly.vertices) balls.push(frameAt(v), [0.95, 0.95, 1.0], MATERIAL_LIT);
  return {
    objects: [
      { mesh: arcTube(arc, p.rodRadius, segments, 10), instances: rods.build() },
      { mesh: sphere(p.rodRadius * 2.2, 10, 16), instances: balls.build() },
    ],
    start: polytopeStart(id, poly),
    lines,
  };
}

/** n + 1 points along the short great-circle arc from a to b. */
function arcPoints(a: Vec4, b: Vec4, n: number): Vec4[] {
  const theta = Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
  const s = Math.sin(theta) || 1;
  return Array.from({ length: n + 1 }, (_, k) => {
    const t = (theta * k) / n;
    const wa = Math.sin(theta - t) / s,
      wb = Math.sin(t) / s;
    return vec4(
      ...([0, 1, 2, 3].map((i) => wa * a[i] + wb * b[i]) as [number, number, number, number]),
    );
  });
}

function css(c: readonly number[]): string {
  return `rgb(${c.map((x) => Math.round(255 * Math.min(1, x))).join(",")})`;
}

/**
 * Start at a cell's centre. The 600-cell looks at a face centre (the view checked against
 * gr_raytracer); the small polytopes look between a face centre and a vertex instead, since
 * straight at a face their few edges lie outside the view.
 */
function polytopeStart(
  id: keyof typeof polytopes,
  poly: ReturnType<(typeof polytopes)["600-cell"]>,
) {
  const c = poly.cellCentre as S3.S3Point;
  let target = poly.faceCentre;
  if (id === "8-cell" || id === "16-cell" || id === "24-cell") {
    const f = poly.faceCentre;
    const v = poly.vertices.reduce((best, x) => (dot(x, f) > dot(best, f) ? x : best));
    target = normalize(vec4(f[0] + v[0], f[1] + v[1], f[2] + v[2], f[3] + v[3]));
  }
  return S3.lookAt(c, target as S3.S3Point, vec4(0, 1, 0, 0));
}

function hopfScene(p: SceneParams): Scene {
  // Fibre over b ∈ S²: the great circle {e^{it}·p} with p̄·i·p = b. Left multiplication by
  // i, j, k turns p into an orthonormal frame (p, ip, jp, kp), which maps the canonical
  // full circle e_w → e_x onto the fibre.
  const fibres = new InstanceWriter();
  const lines: { points: Vec4[]; colour: string }[] = [];
  for (let r = 0; r < p.hopfRings; r++) {
    const lat = -Math.PI / 2 + (Math.PI * (r + 0.5)) / p.hopfRings;
    for (let k = 0; k < p.hopfFibres; k++) {
      const lon = (2 * Math.PI * (k + 0.37 * r)) / p.hopfFibres;
      const b = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
      const q = rotationBetween([1, 0, 0], b);
      const pt = qconj(q);
      const m = fromColumns(qmul(QI, pt), qmul(QJ, pt), qmul(QK, pt), pt);
      const colour = hsv(k / p.hopfFibres, 0.55 + 0.4 * (r / p.hopfRings), 1);
      fibres.push(m, colour, MATERIAL_LIT);
      const ip = qmul(QI, pt);
      lines.push({
        points: Array.from({ length: 49 }, (_, i) => {
          const t = (2 * Math.PI * i) / 48;
          return vec4(
            ...([0, 1, 2, 3].map((c) => Math.cos(t) * pt[c] + Math.sin(t) * ip[c]) as [
              number,
              number,
              number,
              number,
            ]),
          );
        }),
        colour: css(colour),
      });
    }
  }
  const start = S3.lookAt(
    S3.point(vec4(0.15, 0.1, 0.2, 1)),
    S3.point(vec4(1, 0.2, 0.1, 0.3)),
    vec4(0, 0, 1, 0),
  );
  return {
    objects: [{ mesh: arcTube(2 * Math.PI, p.rodRadius, 256, 8), instances: fibres.build() }],
    start,
    lines,
  };
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

function cliffordScene(p: SceneParams): Scene {
  const alpha = Math.PI / 4;
  const surface = new InstanceWriter();
  surface.push(identity(), [0.12, 0.42, 0.5], MATERIAL_GRID);
  // With a common divisor d the curve closes after a d-th of the way: it is a link of d equal knots.
  const [knotP, knotQ] = [Math.max(1, Math.round(p.knotP)), Math.max(1, Math.round(p.knotQ))];
  const loops = gcd(knotP, knotQ);
  const n = Math.round(720 / loops);
  const strands = Array.from({ length: loops }, (_, loop) =>
    Array.from({ length: n }, (_, k): Vec4 => {
      const t = (2 * Math.PI * k) / n / loops;
      const u = knotQ * t + (2 * Math.PI * loop) / knotP;
      return vec4(
        Math.cos(alpha) * Math.cos(knotP * t),
        Math.cos(alpha) * Math.sin(knotP * t),
        Math.sin(alpha) * Math.cos(u),
        Math.sin(alpha) * Math.sin(u),
      );
    }),
  );
  const knot = new InstanceWriter();
  knot.push(identity(), [1, 0.55, 0.15], MATERIAL_EMISSIVE);
  return {
    objects: [
      { mesh: torus(alpha, 192, 192), instances: surface.build() },
      ...strands.map((points) => ({
        mesh: curveTube(points, true, p.rodRadius * 1.5, 10),
        instances: knot.build(),
      })),
    ],
    // On the core circle {x = y = 0}, at distance π/4 from the torus everywhere.
    start: S3.lookAt(S3.ORIGIN, S3.point(vec4(1, 0, 0, 1)), vec4(0, 1, 0, 0)),
    lines: [
      ...strands.map((points) => ({
        points: [...points.filter((_, i) => i % 3 === 0), points[0]],
        colour: "rgb(255,140,40)",
      })),
      // The two core circles the torus winds around.
      {
        points: Array.from({ length: 65 }, (_, i) =>
          vec4(Math.cos((i * Math.PI) / 32), Math.sin((i * Math.PI) / 32), 0, 0),
        ),
        colour: "rgb(90,140,160)",
      },
      {
        points: Array.from({ length: 65 }, (_, i) =>
          vec4(0, 0, Math.cos((i * Math.PI) / 32), Math.sin((i * Math.PI) / 32)),
        ),
        colour: "rgb(90,140,160)",
      },
    ],
  };
}

function dustScene(p: SceneParams, lamp: boolean): Scene {
  const rnd = seeded(7);
  const variants = 4;
  const writers = Array.from({ length: variants }, () => new InstanceWriter());
  const points: Vec4[] = [];
  const boulders: Boulder[] = [];
  for (let i = 0; i < p.dustCount; i++) {
    const shade = 0.45 + 0.35 * rnd();
    const tint: Boulder["tint"] = lamp
      ? [shade, shade, shade]
      : hsv(0.07 + 0.06 * rnd(), 0.35, shade + 0.2);
    const f = randomFrame(rnd);
    writers[i % variants].push(f, tint, MATERIAL_LIT);
    boulders.push({ frame: f, tint, size: p.dustSize });
    if (points.length < 600) points.push(vec4(f[12], f[13], f[14], f[15]));
  }
  const objects: SceneObject[] = writers.map((w, k) => ({
    simple: true,
    mesh: rock(p.dustSize, seeded(100 + k)),
    instances: w.build(),
  }));
  const start = S3.lookAt(S3.ORIGIN, S3.point(vec4(0, 0, -1, 1)), vec4(0, 1, 0, 0));
  if (!lamp) return { objects, boulders, start, points };
  // The lamp sits at the antipode of the start point: every direction leads to it.
  const lampPos = vec4(0, 0, 0, -1);
  const bulb = new InstanceWriter();
  bulb.push(frameAt(lampPos), [1, 0.85, 0.55], MATERIAL_EMISSIVE);
  objects.push({ mesh: sphere(p.dustSize * 3, 12, 16), instances: bulb.build() });
  return { objects, boulders, start, lamp: lampPos, points };
}

export function buildScene(id: SceneId, params: SceneParams): Scene {
  switch (id) {
    case "hopf":
      return hopfScene(params);
    case "clifford":
      return cliffordScene(params);
    case "dust":
      return dustScene(params, false);
    case "lamp":
      return dustScene(params, true);
    default:
      return polytopeScene(id, params);
  }
}
