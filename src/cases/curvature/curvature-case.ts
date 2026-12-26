import { STATIC_BOOST_KNOBS, boostOf } from "../observer-boost";
import { travelReadout } from "../speed-readout";
import { splitRects } from "../../shell/split";
import { type About, type ControlSet, FLY } from "../../shell/controls";
import { easeVelocity, flySpeedKnob, flyTarget } from "../../shell/motion";
import { type Mat4, column, identity, multiply, transformVec } from "../../math/mat4";
import type * as S3 from "../../math/s3";
import {
  type ScaledSpace,
  logFromOrigin,
  rotationTowards,
  spaceOfCurvature,
  translationTo,
  FLAT,
  parseFrame,
} from "../../math/space";
import { vec4 } from "../../math/vec4";
import { MeshBuilder, type MeshData, ball, geodesicTube } from "../../render/curved/mesh-data";
import {
  CurvedRenderer,
  FLOATS_PER_INSTANCE,
  type GpuMesh,
  type InstanceSet,
  type Pane,
} from "../../render/curved/renderer";
import type {
  Case,
  CaseContext,
  KnobDef,
  KnobValues,
  RenderTarget,
  SpeedReadout,
} from "../../shell/case";
import { substeps } from "../../shell/substeps";
import type { InputFrame } from "../../shell/input";
import { decodeNumbers, encodeNumbers } from "../../shell/url-state";
import { applyLook } from "../s3-flight/flight-step";
import { MATERIAL_EMISSIVE, MATERIAL_LIT } from "../s3-flight/scenes";

/** Longest simulation step, in seconds. A frame is covered exactly, in steps no longer than this. */
const SIM_STEP = 1 / 120;

/** Curvature radius (m) at the ends of the dial, |κ| = 1. */
const RADIUS_AT_ONE = 4;
/** Grid spacing (m) and cells each way from the centre. */
const SPACING = 2;
const CELLS = 3;
/** The viewer stays within this distance (m) of the centre, so every pane shows the grid. */
const LEASH = 9;
const AXIS_COLOURS: [number, number, number][] = [
  [0.92, 0.33, 0.27],
  [0.36, 0.8, 0.38],
  [0.33, 0.55, 0.96],
];

function hexToRgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
}

/** Curvature K (1/m²) for a dial value κ in −1..1: K = κ / RADIUS_AT_ONE². */
export function curvatureOf(kappa: number): number {
  return kappa / (RADIUS_AT_ONE * RADIUS_AT_ONE);
}

/**
 * The canonical pose (a tangent vector at the centre in metres, and a rotation at the
 * centre) as a frame of one space: slide the rotated frame out along the geodesic.
 */
export function frameFromPose(s: ScaledSpace, pos: readonly number[], rot: Mat4): Mat4 {
  const u = s.unit;
  return multiply(s.space.translation(pos[0] / u, pos[1] / u, pos[2] / u), rot);
}

/** The inverse of frameFromPose. */
export function poseFromFrame(
  s: ScaledSpace,
  f: Mat4,
): { pos: [number, number, number]; rot: Mat4 } {
  const p = column(f, 3);
  const pos = logFromOrigin(s.space, p).map((x) => x * s.unit) as [number, number, number];
  return { pos, rot: multiply(s.space.inverse(translationTo(s.space, p)), f) };
}

/** Copies a mesh into a builder, moved by the isometry m (positions and normals alike). */
function appendMoved(b: MeshBuilder, mesh: MeshData, m: Mat4): void {
  const v = mesh.vertices;
  const base = b.vertexCount;
  for (let k = 0; k < v.length; k += 10) {
    const p = transformVec(m, vec4(v[k], v[k + 1], v[k + 2], v[k + 3]));
    const n = transformVec(m, vec4(v[k + 4], v[k + 5], v[k + 6], v[k + 7]));
    b.vertex(p, n, v[k + 8], v[k + 9]);
  }
  for (let k = 0; k < mesh.indices.length; k += 3) {
    b.triangle(base + mesh.indices[k], base + mesh.indices[k + 1], base + mesh.indices[k + 2]);
  }
}

/** One view of the grid in one space: its renderer and meshes. */
class View {
  readonly renderer: CurvedRenderer;
  space?: ScaledSpace;
  private K = NaN;
  private balls?: { mesh: GpuMesh; instances: InstanceSet };
  private rods: { mesh: GpuMesh; instances: InstanceSet }[] = [];
  /** Where each ball sits (isometries from the origin), and which is the centre. */
  private places: Mat4[] = [];
  private centre = 0;
  private scratch = new Float32Array(0);

  constructor(ctx: CaseContext) {
    this.renderer = new CurvedRenderer(ctx.gpu);
  }

  /**
   * Lays the grid out in the space of curvature K: every ball at the point reached from the
   * centre by the grid vector (geodesic polar placement), rods along geodesics between
   * neighbours. In E³ that is a cubic grid; in H³ it spreads out, in S³ it bunches up.
   */
  build(K: number, thickness: number): void {
    if (K === this.K) return;
    this.K = K;
    const s = spaceOfCurvature(K);
    this.space = s;
    const { space, unit } = s;
    const r = this.renderer;
    this.destroyMeshes();

    const inside = (v: number[]) =>
      space.curvature !== 1 || Math.hypot(...v) < 0.92 * Math.PI * unit;
    const index = new Map<string, Mat4>();
    this.places = [];
    for (let i = -CELLS; i <= CELLS; i++)
      for (let j = -CELLS; j <= CELLS; j++)
        for (let k = -CELLS; k <= CELLS; k++) {
          const v = [i * SPACING, j * SPACING, k * SPACING];
          if (!inside(v)) continue;
          const m = space.translation(v[0] / unit, v[1] / unit, v[2] / unit);
          index.set(`${i},${j},${k}`, m);
          if (i === 0 && j === 0 && k === 0) this.centre = this.places.length;
          this.places.push(m);
        }
    const rodRadius = thickness / 2 / unit;
    this.balls = {
      mesh: r.createMesh(ball(space, 2.4 * rodRadius, 8, 12)),
      instances: r.createInstances(this.places.length),
    };
    const builders = [new MeshBuilder(), new MeshBuilder(), new MeshBuilder()];
    const origin = vec4(0, 0, 0, 1);
    for (const [key, m] of index) {
      const [i, j, k] = key.split(",").map(Number);
      for (let axis = 0; axis < 3; axis++) {
        const next = [i, j, k];
        next[axis]++;
        const n = index.get(next.join(","));
        if (!n) continue;
        // The neighbour as seen from this ball: its distance and direction.
        const q = transformVec(space.inverse(m), transformVec(n, origin));
        const len = space.distanceFromOrigin(q);
        const frame = multiply(m, rotationTowards([q[0], q[1], q[2]]));
        appendMoved(builders[axis], geodesicTube(space, len, rodRadius, 6, 6), frame);
      }
    }
    this.rods = builders.map((b) => ({
      mesh: r.createMesh(b.build()),
      instances: r.createInstances(1),
    }));
  }

  render(
    encoder: GPUCommandEncoder,
    target: RenderTarget,
    camera: Mat4,
    k: KnobValues,
    time: number,
    pane?: Pane,
  ): void {
    const s = this.space;
    if (!s || !this.balls) return;
    const { space, unit } = s;
    const view = space.inverse(camera);
    const n = this.places.length;
    if (this.scratch.length < n * FLOATS_PER_INSTANCE)
      this.scratch = new Float32Array(n * FLOATS_PER_INSTANCE);
    // view · place composed in f64: in H³ the entries grow like cosh(d).
    for (let i = 0; i < n; i++) {
      const off = i * FLOATS_PER_INSTANCE;
      this.scratch.set(multiply(view, this.places[i]), off);
      const centre = i === this.centre;
      this.scratch.set(
        centre ? [1, 0.82, 0.3, MATERIAL_EMISSIVE] : [0.92, 0.92, 0.95, MATERIAL_LIT],
        off + 16,
      );
    }
    this.balls.instances.write(this.scratch, n);
    const one = new Float32Array(FLOATS_PER_INSTANCE);
    one.set(view);
    this.rods.forEach((rod, axis) => {
      one.set([...AXIS_COLOURS[axis], MATERIAL_LIT], 16);
      rod.instances.write(one, 1);
    });
    const reach = Math.sqrt(3) * CELLS * SPACING + LEASH;
    this.renderer.render(
      encoder,
      target,
      {
        view: identity(),
        fovY: ((k.fov as number) * Math.PI) / 180,
        radius: unit,
        time,
        fogColor: hexToRgb(k.fogColor as string),
        fogDensity: k.fog as number,
        headlight: 0.85,
        ambient: 0.18,
        antipodal: true,
        boost: boostOf(k),
        curvature: space.curvature,
        maxDistance: space.curvature === 1 ? 2 * Math.PI : reach / unit,
      },
      [this.balls, ...this.rods],
      pane,
    );
  }

  private destroyMeshes(): void {
    const r = this.renderer;
    for (const item of [this.balls, ...this.rods]) {
      if (!item) continue;
      r.destroyMesh(item.mesh);
      item.instances.destroy();
    }
    this.balls = undefined;
    this.rods = [];
  }

  dispose(): void {
    this.destroyMeshes();
    this.renderer.dispose();
  }
}

/**
 * One dial from hyperbolic through flat to spherical space, over the same grid of balls and
 * rods, measured in metres from its centre. Side by side, the same flight in all three.
 *
 * The viewer's pose is kept in a form every space shares (a canonical pose): the tangent
 * vector at the centre that reaches them, in metres, and their rotation carried back to the
 * centre. Each view turns it into a frame of its own space.
 */
export class CurvatureCase implements Case {
  readonly knobs: readonly KnobDef[] = [
    {
      kind: "number",
      key: "kappa",
      primary: true,
      label: "Curvature κ",
      hint: "Below 0 hyperbolic (H³), 0 flat (E³), above 0 spherical (S³). At ±1 the curvature radius is 4 m.",
      min: -1,
      max: 1,
      step: 0.01,
      default: 0.6,
      marks: [
        { label: "H³", value: -1 },
        { label: "Flat", value: 0 },
        { label: "S³", value: 1 },
      ],
    },
    {
      kind: "select",
      key: "layout",
      basic: true,
      label: "View",
      hint: "Side by side shows the same flight in H³, E³ and S³ at the dial's strength.",
      options: { "One space": "one", "Side by side": "compare" },
      default: "one",
    },
    flySpeedKnob("Speed (m/s)", { min: 0.2, max: 6, step: 0.1, default: 1.5 }),
    {
      kind: "number",
      key: "thickness",
      label: "Rod thickness (m)",
      min: 0.02,
      max: 0.3,
      step: 0.01,
      default: 0.08,
    },
    {
      kind: "number",
      key: "fog",
      folder: "Look",
      label: "Fog (per m)",
      min: 0,
      max: 0.3,
      step: 0.005,
      default: 0.03,
    },
    { kind: "color", key: "fogColor", folder: "Look", label: "Background", default: "#05070d" },
    {
      kind: "number",
      key: "fov",
      folder: "Look",
      label: "Field of view (°)",
      min: 40,
      max: 110,
      step: 1,
      default: 75,
    },
    {
      kind: "number",
      key: "renderScale",
      folder: "Quality",
      label: "Render scale",
      min: 0.25,
      max: 1,
      step: 0.05,
      default: 1,
    },
    ...STATIC_BOOST_KNOBS,
  ];

  readonly about: About = {
    title: "Curvature dial: one grid in H³, E³ and S³",
    summary:
      "The same grid of balls, every one placed at the same distance and direction from the gold centre ball, in a space whose curvature you choose. In flat space it is a cube of cubes. Turn the dial up and space becomes a 3-sphere: the grid bunches together and light from far balls bends round to reach you from all sides. Turn it down and space becomes hyperbolic: the same grid spreads out and the rods between neighbours stretch.",
    tryThis: [
      "Drag κ slowly from −1 to 1 and watch the edge of the grid.",
      "Switch the view to side by side and fly: the same moves in all three spaces.",
      "In S³, look away from the centre: you still see it, from the far side.",
    ],
  };

  private ctx?: CaseContext;
  private views: View[] = [];
  private k: KnobValues = {};
  /** Canonical pose: position as a tangent vector at the centre (m), rotation at the centre. */
  private pos: [number, number, number] = [0, 0, 0];
  private rot: Mat4 = identity();
  private velocity = [0, 0, 0];
  private time = 0;
  private readonly reached: string[] = [];
  private seenEnds = { neg: false, pos: false };

  init(ctx: CaseContext): void {
    this.ctx = ctx;
    this.views = [new View(ctx)];
    this.reset();
  }

  controls(): ControlSet {
    return FLY;
  }

  /** Back to start (R). */
  reset(): void {
    this.pos = [0.6, 0.9, 5];
    this.rot = identity();
    this.velocity = [0, 0, 0];
  }

  benchmark(): void {
    this.reset();
  }

  /** The curvature of each view: the dial's, or −|κ|, 0, +|κ| side by side. */
  private curvatures(): number[] {
    const kappa = this.k.kappa as number;
    if (this.k.layout !== "compare") return [curvatureOf(kappa)];
    const m = Math.abs(kappa) < 0.05 ? 0.6 : Math.abs(kappa);
    return [curvatureOf(-m), 0, curvatureOf(m)];
  }

  /** The viewer's frame in a space, from the canonical pose. */
  private frameIn(s: ScaledSpace): Mat4 {
    return frameFromPose(s, this.pos, this.rot);
  }

  /** Back to the canonical pose from a frame in a space. */
  private setFromFrame(s: ScaledSpace, f: Mat4): void {
    const { pos, rot } = poseFromFrame(s, f);
    const d = Math.hypot(...pos);
    if (d > LEASH) for (let i = 0; i < 3; i++) pos[i] *= LEASH / d;
    this.pos = pos;
    this.rot = rot;
    // At the leash the viewer stops (and stays inside the grid in every view).
    if (d > LEASH) this.velocity = [0, 0, 0];
  }

  update(dt: number, input: InputFrame, k: KnobValues): void {
    this.k = k;
    this.time += dt;
    const Ks = this.curvatures();
    while (this.views.length < Ks.length) this.views.push(new View(this.ctx!));
    while (this.views.length > Ks.length) this.views.pop()!.dispose();
    Ks.forEach((K, i) => this.views[i].build(K, k.thickness as number));
    this.watchDial(k);

    // Fly in the first view's space, then carry the pose back to the shared form.
    const s = this.views[Ks.length === 1 ? 0 : 2].space!;
    let f = applyLook(this.frameIn(s) as S3.S3Isometry, input.look) as Mat4;
    const target = flyTarget(input, k.speed as number);
    const u = s.unit;
    substeps(dt, SIM_STEP, (h) => {
      easeVelocity(this.velocity, target, h);
      const [vr, vu, vf] = this.velocity;
      if (vr || vu || vf)
        f = multiply(f, s.space.translation((vr * h) / u, (vu * h) / u, (-vf * h) / u));
    });
    this.setFromFrame(s, s.space.reorthonormalize(f));
  }

  private watchDial(k: KnobValues): void {
    const kappa = k.kappa as number;
    if (kappa <= -0.9) this.seenEnds.neg = true;
    if (kappa >= 0.9) this.seenEnds.pos = true;
    if (this.seenEnds.neg && this.seenEnds.pos) {
      this.reached.push("sweep");
      this.seenEnds = { neg: kappa <= -0.9, pos: kappa >= 0.9 };
    }
    if (k.layout === "compare" && !this.compared) this.reached.push("compare");
    this.compared = k.layout === "compare";
  }

  private compared = false;

  achieved(): string[] {
    return this.reached.splice(0);
  }

  status(): string {
    const kappa = this.k.kappa as number;
    if (this.k.layout === "compare") return `H³ · E³ · S³ side by side`;
    const s = spaceOfCurvature(curvatureOf(kappa));
    if (s.space.curvature === 0) return `κ = 0 · flat`;
    const name = s.space.curvature > 0 ? "S³" : "H³";
    return `κ = ${kappa.toFixed(2)} · ${name}, R = ${s.unit.toFixed(1)} m`;
  }

  speed(): SpeedReadout {
    return travelReadout(Math.hypot(...this.velocity), this.k);
  }

  readonly poseVersion = 1;

  getPose(): string {
    const r = this.rot;
    return encodeNumbers([...this.pos, r[0], r[1], r[2], r[4], r[5], r[6], r[8], r[9], r[10]]);
  }

  setPose(pose: string): boolean {
    const xs = decodeNumbers(pose, 12);
    if (!xs) return false;
    const [x, y, z, ...m] = xs;
    if (Math.hypot(x, y, z) > LEASH * 1.01) return false;
    const rot = identity();
    rot.set(m.slice(0, 3), 0);
    rot.set(m.slice(3, 6), 4);
    rot.set(m.slice(6, 9), 8);
    // A rotation: orthonormal columns.
    const f = parseFrame(FLAT, rot);
    if (!f) return false;
    this.pos = [x, y, z];
    this.rot = f;
    this.velocity = [0, 0, 0];
    return true;
  }

  render(encoder: GPUCommandEncoder, target: RenderTarget): void {
    const n = this.views.length;
    if (n === 1) {
      const v = this.views[0];
      if (v.space) v.render(encoder, target, this.frameIn(v.space), this.k, this.time);
      return;
    }
    // Side by side: columns on a wide screen, rows on a tall one.
    const rects = splitRects(target.width, target.height, n, 2);
    this.views.forEach((v, i) => {
      if (!v.space) return;
      v.render(encoder, target, this.frameIn(v.space), this.k, this.time, {
        viewport: [...rects[i]],
        load: i > 0,
        store: i < n - 1,
      });
    });
  }

  dispose(): void {
    for (const v of this.views) v.dispose();
    this.views = [];
  }
}
