import { easeVelocity, flyTarget } from "../../shell/motion";
import { type About, type ControlSet, FLY } from "../../shell/controls";
import { ROCKETBOX } from "../../shell/credits";
import { PEOPLE_KNOB, PeopleLoader } from "../../people/people";
import { EYE_POINT, characterPieces } from "../../character/character";
import { type Mat4, identity, multiply, transformVec } from "../../math/mat4";
import * as S3 from "../../math/s3";
import { type Space, rotationTowards } from "../../math/space";
import { vec4 } from "../../math/vec4";
import { type MeshData, ball, fromEuclideanIn, geodesicTube } from "../../render/curved/mesh-data";
import {
  CurvedRenderer,
  type DrawItem,
  FLOATS_PER_INSTANCE,
  type GpuMesh,
  type InstanceSet,
} from "../../render/curved/renderer";
import type {
  Case,
  DiagramContext,
  KnobDef,
  KnobValues,
  RenderTarget,
  CaseContext,
} from "../../shell/case";
import { drawClosedDiagram } from "./diagram";
import { decodeNumbers, encodeNumbers } from "../../shell/url-state";
import { FixedStep } from "../../shell/fixed-step";
import type { InputFrame } from "../../shell/input";
import { applyLook } from "../s3-flight/flight-step";
import { MATERIAL_EMISSIVE, MATERIAL_LIT } from "../s3-flight/scenes";
import {
  type Copy,
  type Quotient,
  SPACES,
  type SpaceId,
  buildQuotient,
  copies,
  wrap,
} from "./quotients";

/** One colour per pair of glued faces, as in gr_raytracer's domain lattices. */
const PAIR_COLOURS: [number, number, number][] = [
  [0.92, 0.31, 0.24],
  [0.35, 0.82, 0.35],
  [0.31, 0.55, 0.96],
  [0.94, 0.67, 0.24],
  [0.75, 0.39, 0.9],
  [0.27, 0.8, 0.8],
];
const FLAG_COLOUR: [number, number, number] = [0.98, 0.9, 0.35];
/** gr_raytracer's flag direction (0.62, 0.48, 0.62), in our axes (x, −y, −z). */
const FLAG_DIRECTION = [0.62, -0.48, -0.62];

const GEOMETRY_KEYS = ["space", "R", "RH", "size", "p", "thickness", "reach", "hReach"];

function hexToRgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
}

interface Item {
  mesh: GpuMesh;
  instances: InstanceSet;
  /** Placement in the fundamental domain; undefined for parts that ride with the camera. */
  model?: Mat4;
  colour: readonly number[];
  material: number;
  lattice: boolean;
}

/**
 * M6: closed universes. A compact space is a quotient of S³ or E³ by a group of isometries; from
 * inside it looks like the cover filled with copies of one fundamental domain, each moved by a
 * group element. The case draws every object once per copy (instancing), and carries the camera
 * back through the glued face when it leaves the domain, as gr_raytracer's quotient.rs does.
 */
export class ClosedCase implements Case {
  readonly knobs: readonly KnobDef[] = [
    {
      kind: "select",
      key: "space",
      hint: "Which cell and how its faces are glued. The first three are flat, the next three are made from S³, the last two from hyperbolic space.",
      primary: true,
      label: "Space",
      options: SPACES,
      default: "poincare",
      // Sizes that make each domain a few metres across, so you see yourself in the next copy.
      presets: {
        "three-torus": { size: 4, thickness: 0.06, speed: 2 },
        "half-turn": { size: 4, thickness: 0.06, speed: 2 },
        "mirror-flip": { size: 4, thickness: 0.06, speed: 2 },
        quaternionic: { R: 5, thickness: 0.06, speed: 2 },
        poincare: { R: 10, thickness: 0.08, speed: 2 },
        lens: { R: 6, p: 5, thickness: 0.06, speed: 2 },
        "seifert-weber": { RH: 3, thickness: 0.06, speed: 2 },
        "right-angled": { RH: 3, thickness: 0.06, speed: 2 },
      },
    },
    {
      kind: "number",
      key: "R",
      hint: "Radius of the 3-sphere the spherical spaces are made from.",
      visible: (v) => ["quaternionic", "poincare", "lens"].includes(v.space as string),
      label: "Radius R (m, S³)",
      min: 3,
      max: 40,
      step: 0.5,
      default: 10,
    },
    {
      kind: "number",
      key: "size",
      hint: "Side of the cube for the flat spaces.",
      visible: (v) => ["three-torus", "half-turn", "mirror-flip"].includes(v.space as string),
      label: "Cube side (m, flat)",
      min: 2,
      max: 20,
      step: 0.5,
      default: 4,
    },
    {
      kind: "number",
      key: "RH",
      hint: "Curvature radius of hyperbolic space, for the last two spaces.",
      visible: (v) => ["seifert-weber", "right-angled"].includes(v.space as string),
      label: "Curvature radius (m, H³)",
      min: 1,
      max: 20,
      step: 0.5,
      default: 3,
    },
    {
      kind: "number",
      key: "p",
      hint: "L(p,1) is S³ divided by p turns along the Hopf circles, so you see p copies along each.",
      label: "Lens p",
      min: 2,
      max: 12,
      step: 1,
      default: 5,
      visible: (v) => v.space === "lens",
    },
    {
      kind: "boolean",
      key: "self",
      basic: true,
      hint: "Draw your own ship, so every copy of it shows you where you are.",
      label: "Show yourself",
      default: true,
    },
    PEOPLE_KNOB,
    {
      kind: "boolean",
      key: "lattice",
      basic: true,
      hint: "Draw the edges of the cell and of its copies.",
      label: "Show domain lattice",
      default: true,
    },
    {
      kind: "number",
      key: "speed",
      label: "Speed (m/s)",
      min: 0.5,
      max: 20,
      step: 0.5,
      default: 2,
    },
    {
      kind: "number",
      key: "reach",
      hint: "How far out copies are drawn, in cube sides.",
      visible: (v) => ["three-torus", "half-turn", "mirror-flip"].includes(v.space as string),
      folder: "Scene details",
      label: "Copies out to (cube sides, flat)",
      min: 1,
      max: 8,
      step: 0.5,
      default: 4,
    },
    {
      kind: "number",
      key: "hReach",
      hint: "How far out copies are drawn in hyperbolic space.",
      visible: (v) => ["seifert-weber", "right-angled"].includes(v.space as string),
      folder: "Scene details",
      label: "Copies out to (R, hyperbolic)",
      min: 1.5,
      max: 5,
      step: 0.1,
      default: 3.5,
    },
    {
      kind: "number",
      key: "thickness",
      folder: "Scene details",
      label: "Rod thickness (m)",
      min: 0.02,
      max: 0.5,
      step: 0.01,
      default: 0.08,
    },
    {
      kind: "number",
      key: "wallFade",
      hint: "How much darker a copy gets for each wall the light crosses, so near copies stand out.",
      folder: "Scene details",
      label: "Dimming per wall crossed",
      min: 0.5,
      max: 1,
      step: 0.01,
      default: 0.85,
    },
    {
      kind: "number",
      key: "fog",
      folder: "Look",
      label: "Fog (per m)",
      min: 0,
      max: 0.2,
      step: 0.002,
      default: 0.01,
    },
    { kind: "color", key: "fogColor", folder: "Look", label: "Background", default: "#05070d" },
    {
      kind: "number",
      key: "fov",
      folder: "Look",
      label: "Field of view (°)",
      min: 40,
      max: 120,
      step: 1,
      default: 75,
    },
    {
      kind: "number",
      key: "renderScale",
      hint: "Draws fewer pixels and scales them up, for speed on slower GPUs.",
      folder: "Quality",
      label: "Render scale",
      min: 0.25,
      max: 1,
      step: 0.05,
      default: 1,
    },
  ];
  readonly about: About = {
    title: "Closed universes",
    summary:
      "Each space here is finite with no edge, made by gluing the faces of one cell. Fly through a wall and you come back in through the glued one. Light does the same, so the space looks like an endless lattice of copies, and every other figure you see is you.",
    tryThis: [
      "Find yourself: look for the figure that turns when you turn.",
      "Compare the 3-torus with the half-turn space, where every other copy is rotated.",
      "Try the Poincaré dodecahedral space, S³ divided by a group of 120 rotations.",
      "Turn on Show domain lattice to see the glued walls.",
    ],
    credits: [ROCKETBOX],
  };

  controls(): ControlSet {
    return FLY;
  }

  private renderer?: CurvedRenderer;
  private people?: PeopleLoader;
  private items: Item[] = [];
  private quotient?: Quotient;
  private copyList: Copy[] = [];
  private geometryKey = "";
  private camera: Mat4 = identity();
  private velocity = [0, 0, 0];
  private readonly sim = new FixedStep(1 / 120);
  private time = 0;
  private k: KnobValues = {};
  private scratch = new Float32Array(0);
  /** Distance from the domain's centre to its nearest face, in model units. */
  private inradius = 1;

  private reduceMotion = () => false;

  init(ctx: CaseContext): void {
    const gpu = ctx.gpu;
    this.reduceMotion = () => ctx.settings.reduceMotion;
    this.renderer = new CurvedRenderer(gpu);
    this.people = new PeopleLoader(gpu, this.renderer);
  }

  /** Metres per model unit: the curvature radius R in S³ and H³, 1 in E³. */
  private unit(): number {
    const c = this.quotient?.space.curvature;
    return c === 0 ? 1 : c === 1 ? (this.k.R as number) : (this.k.RH as number);
  }

  /** How far out copies are drawn, in model units; everything for a finite group. */
  private reach(): number {
    const k = this.k;
    const c = this.quotient!.space.curvature;
    if (c === 1) return Infinity;
    return c === 0 ? (k.reach as number) * (k.size as number) : (k.hReach as number);
  }

  private rebuild(k: KnobValues): void {
    const r = this.renderer!;
    for (const item of this.items) {
      r.destroyMesh(item.mesh);
      item.instances.destroy();
    }
    this.items = [];
    const spaceChanged = this.quotient === undefined || !this.geometryKey.startsWith(`${k.space}|`);
    const q = buildQuotient(k.space as SpaceId, { size: k.size as number, p: k.p as number });
    this.quotient = q;
    const space = q.space;
    const unit = this.unit();
    this.copyList = copies(q, this.reach());

    const add = (
      mesh: MeshData,
      colour: readonly number[],
      model?: Mat4,
      material = MATERIAL_LIT,
    ) =>
      this.items.push({
        mesh: r.createMesh(mesh),
        instances: r.createInstances(this.copyList.length),
        model,
        colour,
        material,
        lattice: model !== undefined,
      });

    // The lattice: a rod from the domain's centre to the centre of every face. Each pairing
    // carries a face centre to its partner's, so the rods join into one network across copies.
    const rodRadius = (k.thickness as number) / 2 / unit;
    const origin = vec4(0, 0, 0, 1);
    let inradius = Infinity;
    for (const f of q.faces) {
      const beyond = transformVec(space.inverse(f.pairing), origin);
      const centre = space.midpoint(origin, beyond);
      const d = space.distanceFromOrigin(centre);
      inradius = Math.min(inradius, d);
      const dir = [centre[0], centre[1], centre[2]];
      add(
        geodesicTube(space, d, rodRadius, 24, 10),
        PAIR_COLOURS[f.pair % 6],
        rotationTowards(dir),
      );
    }
    add(
      geodesicTube(space, 0.3 * inradius, rodRadius * 1.3, 8, 10),
      FLAG_COLOUR,
      rotationTowards(FLAG_DIRECTION),
    );
    add(ball(space, rodRadius * 2.5, 10, 16), [0.95, 0.95, 0.95], identity(), MATERIAL_EMISSIVE);

    // You as the simple figure (the gr_raytracer character), placed each frame so its eye is at the camera.
    for (const piece of characterPieces) {
      const pos = Array.from(piece.positions, (x) => x / unit);
      add(fromEuclideanIn(space, pos, piece.normals, piece.indices), piece.colour);
    }

    this.inradius = inradius;
    if (spaceChanged) this.resetCamera();
    else this.camera = wrap(q, this.camera).frame;
  }

  /** Start behind the domain's centre, looking at it, so the hub of the lattice is in view. */
  /** Back to start (R). */
  reset(): void {
    this.resetCamera();
  }

  private resetCamera(): void {
    const space = this.quotient!.space;
    const d = this.inradius;
    this.camera = multiply(space.translation(0, 0.12 * d, 0.55 * d), S3.axisRotation(2, 1, 0.12));
    this.velocity = [0, 0, 0];
    this.crossed = 0;
  }

  benchmark(): void {
    this.resetCamera();
  }

  readonly mapOnStart = true;
  private crossed = 0;
  private readonly news: string[] = [];

  status(): string {
    return `${this.crossed} ${this.crossed === 1 ? "wall" : "walls"} crossed`;
  }

  private readonly reached: string[] = [];

  achieved(): string[] {
    return this.reached.splice(0);
  }

  events(): string[] {
    return this.news.splice(0);
  }

  readonly poseVersion = 1;

  getPose(): string {
    return encodeNumbers(this.camera);
  }

  setPose(pose: string): boolean {
    const xs = decodeNumbers(pose, 16);
    if (!xs || !this.quotient) return false;
    const frame = this.quotient.space.reorthonormalize(Float64Array.from(xs));
    if (!frame.every(Number.isFinite)) return false;
    this.camera = wrap(this.quotient, frame).frame;
    this.velocity = [0, 0, 0];
    return true;
  }

  update(dt: number, input: InputFrame, k: KnobValues): void {
    this.k = k;
    const key = GEOMETRY_KEYS.map((g) => String(k[g])).join("|");
    if (key !== this.geometryKey) {
      this.geometryKey = key;
      this.rebuild(k);
    }
    this.time += dt;
    const q = this.quotient!;
    const space = q.space;
    const unit = this.unit();
    // Rotations of the camera's own axes are the same matrices in all three models.
    let f = applyLook(this.camera as S3.S3Isometry, input.look) as Mat4;
    const target = flyTarget(input, k.speed as number);
    this.sim.advance(dt, (h) => {
      easeVelocity(this.velocity, target, h);
      const [vr, vu, vf] = this.velocity;
      if (vr || vu || vf) {
        f = multiply(f, space.translation((vr * h) / unit, (vu * h) / unit, (-vf * h) / unit));
        const w = wrap(q, f);
        if (w.frame !== f) {
          this.crossed++;
          if (this.crossed === 1) this.reached.push("wall");
          if (this.crossed === 5) this.reached.push("five");
          if (this.crossed === 1) {
            this.news.push("Through a wall: you came back in through the face glued to it.");
          }
        }
        f = w.frame;
      }
    });
    this.camera = space.reorthonormalize(f);
  }

  diagram(d: DiagramContext): void {
    if (!this.quotient) return;
    const flat = this.quotient.space.curvature === 0;
    drawClosedDiagram(
      d,
      this.quotient,
      this.camera,
      this.copyList,
      flat ? 2.5 * (this.k.size as number) : 1,
    );
  }

  render(encoder: GPUCommandEncoder, target: RenderTarget): void {
    const r = this.renderer;
    const q = this.quotient;
    if (!r || !q) return;
    const k = this.k;
    const space: Space = q.space;
    const unit = this.unit();
    const view = space.inverse(this.camera);
    const fade = k.wallFade as number;
    // You float, breathing; the camera is at your eyes, so the figure hangs below it.
    const people = k.self ? this.people?.get(k.people) : undefined;
    const motion = { distance: 0, walk: 0, time: this.reduceMotion() ? 0 : this.time };
    const [ex, ey, ez] = people?.eye(motion) ?? EYE_POINT;
    const you = multiply(this.camera, space.translation(-ex / unit, -ey / unit, -ez / unit));

    const n = this.copyList.length;
    const viewCopies = this.copyList.map((c) => multiply(view, c.g));
    if (this.scratch.length < n * FLOATS_PER_INSTANCE)
      this.scratch = new Float32Array(n * FLOATS_PER_INSTANCE);
    people?.set(
      { view: identity(), unit, curvature: space.curvature },
      {
        places: viewCopies.map((v, i) => ({
          frame: multiply(v, you),
          brightness: Math.pow(fade, this.copyList[i].walls),
        })),
        motion,
      },
    );
    const draw: DrawItem[] = [];
    for (const item of this.items) {
      if (item.lattice ? !k.lattice : !k.self || people) continue;
      const model = item.model ?? you;
      for (let i = 0; i < n; i++) {
        const c = this.copyList[i];
        // view · g · model composed here in f64: in H³ the entries of g grow like cosh(d), and
        // an f32 product on the GPU would lose the copies far out.
        const m = multiply(viewCopies[i], model);
        const off = i * FLOATS_PER_INSTANCE;
        this.scratch.set(m, off);
        const dim = Math.pow(fade, c.walls);
        this.scratch[off + 16] = item.colour[0] * dim;
        this.scratch[off + 17] = item.colour[1] * dim;
        this.scratch[off + 18] = item.colour[2] * dim;
        this.scratch[off + 19] = item.material;
      }
      item.instances.write(this.scratch, n);
      draw.push(item);
    }

    // Depth spans out to the farthest copy (two domain diameters past the reach is plenty).
    const reach = this.reach();
    const maxDistance = Number.isFinite(reach) ? reach + 4 * this.inradius : 2 * Math.PI;
    // Where the copies stop (flat, hyperbolic), fog hides the edge.
    const fogDensity = Number.isFinite(reach)
      ? Math.max(k.fog as number, 1.2 / (reach * unit))
      : (k.fog as number);
    r.render(
      encoder,
      target,
      {
        // Instances already carry the view (composed in f64 above).
        view: identity(),
        fovY: ((k.fov as number) * Math.PI) / 180,
        radius: unit,
        time: this.time,
        fogColor: hexToRgb(k.fogColor as string),
        fogDensity,
        headlight: 0.85,
        ambient: 0.15,
        // With −1 in the group the antipodal images are copies already.
        antipodal: !q.containsAntipode,
        curvature: space.curvature,
        maxDistance,
      },
      draw,
      undefined,
      people && this.people?.drawers,
    );
  }

  dispose(): void {
    this.people?.dispose();
    this.renderer?.dispose();
    for (const item of this.items) item.instances.destroy();
  }
}
