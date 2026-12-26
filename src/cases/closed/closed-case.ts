import { STATIC_BOOST_KNOBS, boostOf } from "../observer-boost";
import { travelReadout } from "../speed-readout";
import { easeVelocity, flySpeedKnob, flyTarget } from "../../shell/motion";
import { type About, type ControlSet, FLY } from "../../shell/controls";
import { ROCKETBOX } from "../../shell/credits";
import { PEOPLE_KNOB, PeopleLoader } from "../../people/people";
import { EYE_POINT, characterPieces } from "../../character/character";
import { type Mat4, identity, multiply, transformVec } from "../../math/mat4";
import * as S3 from "../../math/s3";
import { type Space, parseFrame, rotationTowards } from "../../math/space";
import { vec4 } from "../../math/vec4";
import {
  type MeshData,
  ball,
  fromEuclideanIn,
  geodesicTube,
  joined,
} from "../../render/curved/mesh-data";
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
  SpeedReadout,
} from "../../shell/case";
import { Cover, type Sight, sightTest } from "./cover";
import { drawClosedDiagram } from "./diagram";
import { decodeNumbers, encodeNumbers } from "../../shell/url-state";
import { substeps } from "../../shell/substeps";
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

/** Longest simulation step, in seconds. A frame is covered exactly, in steps no longer than this. */
const SIM_STEP = 1 / 120;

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

const GEOMETRY_KEYS = ["space", "R", "RH", "size", "p", "thickness"];
/** From this many metres on (as they would look in flat space), rods are drawn with fewer sides. */
const COARSE_METRES = 12;
/** No part of you is farther than this from your eyes, in metres. */
const FIGURE_METRES = 2;

function hexToRgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
}

interface Item {
  mesh: GpuMesh;
  instances: InstanceSet;
  colour: readonly number[];
  material: number;
  /** Part of the lattice, for near or for far copies; or of you. */
  part: "near" | "far" | "you";
}

/** 1 near the camera, falling smoothly to 0 for a figure `end` away (model units). */
function fadeOut(space: Space, frame: Mat4, end: number): number {
  const d = space.distanceFromOrigin(vec4(frame[12], frame[13], frame[14], frame[15]));
  const t = Math.min(1, Math.max(0, (end - d) / (0.6 * end)));
  return t * t * (3 - 2 * t);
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
        "seifert-weber": { RH: 3, hReach: 4, thickness: 0.06, speed: 2 },
        // Its cells are smaller, so more of them are in sight.
        "right-angled": { RH: 3, hReach: 3.5, thickness: 0.06, speed: 2 },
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
    flySpeedKnob("Speed (m/s)", { min: 0.5, max: 20, step: 0.5, default: 2 }),
    {
      kind: "number",
      key: "reach",
      hint: "How far you see. Copies fade out towards this distance, in cube sides.",
      visible: (v) => ["three-torus", "half-turn", "mirror-flip"].includes(v.space as string),
      folder: "Scene details",
      label: "View distance (cube sides, flat)",
      min: 1,
      max: 8,
      step: 0.5,
      default: 6,
    },
    {
      kind: "number",
      key: "hReach",
      hint: "How far you see in hyperbolic space. The number of copies grows exponentially with it.",
      visible: (v) => ["seifert-weber", "right-angled"].includes(v.space as string),
      folder: "Scene details",
      label: "View distance (R, hyperbolic)",
      min: 1.5,
      max: 4.5,
      step: 0.1,
      default: 4,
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
      hint: "How much darker things get for each wall the light crosses (on average over directions), so near copies stand out.",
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
    ...STATIC_BOOST_KNOBS,
  ];
  readonly about: About = {
    title: "Closed universes",
    summary:
      "Each space here is finite with no edge, made by gluing the faces of one cell. Fly through a wall and you come back in through the glued one. Light does the same, so the space looks like an endless lattice of copies, and every other figure you see is you.",
    tryThis: [
      "Find yourself: look for the figure that turns when you turn.",
      "Compare the 3-torus with the half-turn space, where every other copy is rotated.",
      "Try the Poincaré dodecahedral space, S³ divided by a group of 120 rotations.",
      "Under Observer boost, set β to 0.9 c: your copies ahead crowd together and turn blue.",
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
  private cover?: Cover;
  /** The copies around the domain, for the map. */
  private copyList: Copy[] = [];
  private geometryKey = "";
  private camera: Mat4 = identity();
  private velocity = [0, 0, 0];
  private time = 0;
  private k: KnobValues = {};
  private scratch = new Float32Array(0);
  /** Distance from the domain's centre to its nearest face, in model units. */
  private inradius = 1;
  /** Within this distance of the centre lies all of the lattice in one copy. */
  private latticeRadius = 1;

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

  /** How far you see, in model units; everything for a finite group. */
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
    this.cover = new Cover(q);
    this.copyList = copies(q, space.curvature === 0 ? 4 * (k.size as number) : 3.5);

    const add = (
      part: Item["part"],
      mesh: MeshData,
      colour: readonly number[],
      material = MATERIAL_LIT,
    ) =>
      this.items.push({
        mesh: r.createMesh(mesh),
        instances: r.createInstances(),
        colour,
        material,
        part,
      });

    // The lattice: a rod from the domain's centre to the centre of every face. Each pairing
    // carries a face centre to its partner's, so the rods join into one network across copies.
    const rodRadius = (k.thickness as number) / 2 / unit;
    const origin = vec4(0, 0, 0, 1);
    let inradius = Infinity;
    const rods = new Map<number, { d: number; model: Mat4 }[]>();
    for (const f of q.faces) {
      const beyond = transformVec(space.inverse(f.pairing), origin);
      const centre = space.midpoint(origin, beyond);
      const d = space.distanceFromOrigin(centre);
      inradius = Math.min(inradius, d);
      const dir = [centre[0], centre[1], centre[2]];
      const colour = f.pair % 6;
      rods.set(colour, [...(rods.get(colour) ?? []), { d, model: rotationTowards(dir) }]);
    }
    const flag = rotationTowards(FLAG_DIRECTION);
    for (const [part, along, sides] of [
      ["near", 24, 10],
      ["far", 4, 6],
    ] as const) {
      const tube = (d: number, radius: number, model: Mat4) => ({
        mesh: geodesicTube(space, d, radius, along, sides),
        model,
      });
      // One mesh per colour, so a copy needs few instances.
      for (const [colour, rs] of rods)
        add(part, joined(rs.map((x) => tube(x.d, rodRadius, x.model))), PAIR_COLOURS[colour]);
      add(part, joined([tube(0.3 * inradius, rodRadius * 1.3, flag)]), FLAG_COLOUR);
      const hub = ball(space, rodRadius * 2.5, sides, sides + 6);
      add(part, hub, [0.95, 0.95, 0.95], MATERIAL_EMISSIVE);
    }
    this.latticeRadius = inradius + 3 * rodRadius;

    // You as the simple figure (the gr_raytracer character), placed each frame so its eye is at the camera.
    for (const piece of characterPieces) {
      const pos = Array.from(piece.positions, (x) => x / unit);
      add("you", fromEuclideanIn(space, pos, piece.normals, piece.indices), piece.colour);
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

  speed(): SpeedReadout {
    return travelReadout(Math.hypot(...this.velocity), this.k);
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
    const frame = parseFrame(this.quotient.space, xs);
    if (!frame) return false;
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
    substeps(dt, SIM_STEP, (h) => {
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
    // You float, breathing; the camera is at your eyes, so the figure hangs below it.
    const people = k.self ? this.people?.get(k.people) : undefined;
    const motion = { distance: 0, walk: 0, time: this.reduceMotion() ? 0 : this.time };
    const [ex, ey, ez] = people?.eye(motion) ?? EYE_POINT;
    const you = multiply(this.camera, space.translation(-ex / unit, -ey / unit, -ez / unit));

    const reach = this.reach();
    const finite = !Number.isFinite(reach);
    const figure = FIGURE_METRES / unit;
    const boost = boostOf(k);
    const sight: Sight = {
      view,
      distance: reach,
      fovY: ((k.fov as number) * Math.PI) / 180,
      aspect: target.width / target.height,
      boost,
    };
    // In H³ most of the volume of a ball is near its surface, so every bit of search radius costs
    // dearly: search only as far as the lattice needs. You may be nearer the corner of a copy
    // than its lattice gets; then your copies fade out that much sooner.
    const radius = space.curvature < 0 ? this.latticeRadius : q.circumradius + figure;
    const placed = this.cover!.inSight(sight, radius);
    const fromCentre = space.distanceFromOrigin(transformVec(this.camera, vec4(0, 0, 0, 1)));
    const lastFigure = reach - Math.max(0, fromCentre - radius);
    const seen = (ball: number, frames: Mat4[]): Mat4[] => {
      if (finite) return frames;
      const inSight = sightTest(space, sight, ball);
      return frames.filter((m) => inSight(m[12], m[13], m[14]));
    };
    const lattice = k.lattice ? seen(this.latticeRadius, placed) : [];
    const isFar = (m: Mat4): boolean => Math.hypot(m[12], m[13], m[14]) * unit > COARSE_METRES;
    // view · g · model is composed in f64: in H³ the entries of g grow like cosh(d), and an f32
    // product on the GPU would lose the copies far out.
    const yous = k.self
      ? seen(
          figure,
          placed.map((v) => multiply(v, you)),
        )
      : [];
    const shown = yous.map((m) => (lastFigure < reach ? fadeOut(space, m, lastFigure) : 1));
    people?.set(
      { view: identity(), unit, curvature: space.curvature, boost },
      {
        places: yous.map((frame, i) => ({ frame, brightness: shown[i] })),
        motion,
      },
    );
    const frames = {
      near: lattice.filter((m) => !isFar(m)),
      far: lattice.filter(isFar),
      you: people ? [] : yous,
    };
    const draw: DrawItem[] = [];
    for (const item of this.items) {
      const places = frames[item.part];
      if (places.length === 0) continue;
      if (this.scratch.length < places.length * FLOATS_PER_INSTANCE)
        this.scratch = new Float32Array(2 * places.length * FLOATS_PER_INSTANCE);
      places.forEach((m, i) => {
        const off = i * FLOATS_PER_INSTANCE;
        this.scratch.set(m, off);
        const dim = item.part === "you" ? shown[i] : 1;
        for (let j = 0; j < 3; j++) this.scratch[off + 16 + j] = item.colour[j] * dim;
        this.scratch[off + 19] = item.material;
      });
      item.instances.write(this.scratch, places.length);
      draw.push(item);
    }

    r.render(
      encoder,
      target,
      {
        // Instances already carry the view (composed in f64 above).
        view: identity(),
        fovY: sight.fovY,
        radius: unit,
        time: this.time,
        fogColor: hexToRgb(k.fogColor as string),
        fogDensity: k.fog as number,
        // Dimming by distance, not by a count of walls per copy: the count starts at the camera's
        // cell, so every copy would change brightness when you cross a wall.
        dimming: -Math.log(k.wallFade as number) * this.cover!.wallsPerUnit,
        endDistance: finite ? undefined : reach,
        headlight: 0.85,
        ambient: 0.15,
        // With −1 in the group the antipodal images are copies already.
        antipodal: !q.containsAntipode,
        curvature: space.curvature,
        boost,
        maxDistance: finite ? 2 * Math.PI : reach + 2 * this.latticeRadius,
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
