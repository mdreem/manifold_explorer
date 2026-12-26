import { STATIC_BOOST_KNOBS, boostOf } from "../observer-boost";
import { travelReadout } from "../speed-readout";
import { RUN_BOOST, WALK_SPEED_KNOBS, flyTarget, parseAxes } from "../../shell/motion";
import { decodeNumbers, encodeNumbers } from "../../shell/url-state";
import { type About, type ControlSet, FLY_LINES, WALK } from "../../shell/controls";
import { type Mat4, column, identity, transformVec } from "../../math/mat4";
import * as S3 from "../../math/s3";
import { vec4 } from "../../math/vec4";
import { type MeshData, rock, sphere } from "../../render/curved/mesh-data";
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
import { substeps } from "../../shell/substeps";
import type { InputFrame } from "../../shell/input";
import { applyLook, flyStep } from "../s3-flight/flight-step";
import {
  InstanceWriter,
  MATERIAL_EMISSIVE,
  MATERIAL_GRID,
  MATERIAL_LIT,
  hsv,
} from "../s3-flight/scenes";
import {
  type CharacterPiece,
  type CharacterPose,
  HairSpring,
  EYE_POINT,
  characterPieces,
  partTransforms,
  pieceMesh,
} from "../../character/character";
import { METRES_PER_PHASE, type Walker, seeded, spawnWalker, stepCrowd } from "../../ground/ground";
import { PEOPLE_KNOB, PeopleLoader, type PlayerMotion, easeWalk } from "../../people/people";
import { GROUND_KNOBS, MeadowDrawer, bumpsOf } from "../../ground/meadow";
import { spaceWaves } from "../../ground/relief";
import { type Shadow, Terrain, sphereChart } from "../../ground/terrain";
import { SPHERICAL, parseFrame } from "../../math/space";
import { MaterialsLoader } from "../../scenery/materials";
import { plantHouses, plantTrees, rockShadow, shadowOf } from "../../scenery/plant";
import { type Planted, SCENERY_KNOB, SceneryLoader } from "../../scenery/scenery";
import { EZ_TREE, ROCKETBOX } from "../../shell/credits";
import { agentColour, bobAcceleration } from "../../character/appearance";
import { drawWorldDiagram } from "./diagram";
import { houseRoof, houseWalls, treeCrown, treeTrunk } from "./props";
import { SphereWall, type Vec3, type WallPose, cross, norm3, turn, walk, wallFrame } from "./wall";

/** Longest simulation step, in seconds. A frame is covered exactly, in steps no longer than this. */
const SIM_STEP = 1 / 60;

type Agent = Walker<WallPose>;

const CENTRE = vec4(0, 0, 0, 1);
const EYE_HEIGHT = 1.6;
const JUMP_SPEED = 4.5;

function hexToRgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
}

interface PieceDraw {
  piece: CharacterPiece;
  mesh: GpuMesh;
  instances: InstanceSet;
  data: Float32Array;
}

/**
 * M3: people on the inner wall of a geodesic sphere of radius ρ in S³, like on Earth.
 * Gravity points away from the centre c, walking is a rotation about c, and the radius knob
 * morphs the world from a bowl (ρ < πR/2) through a flat-looking great sphere (ρ = πR/2)
 * to a planet (ρ > πR/2).
 */
/** Default trees per 1000 m² of wall (one per 25 m², as before the knob). */
export const TREE_DENSITY = 40;
/** Default houses per 1000 m² of wall, and the most there are, whatever the world's size. */
export const HOUSE_DENSITY = 4;
export const MAX_HOUSES = 40;
/** Upper bound on tree instances, whatever the density and world size. */
export const MAX_TREES = 2000;

/** Area of the wall, the sphere of radius ρ in an S³ of radius R. */
export function wallArea(R: number, rho: number): number {
  return 4 * Math.PI * (R * Math.sin(rho)) ** 2;
}

/** How many trees to plant for a wall area (m²) and a density (per 1000 m²). */
export function treeCount(area: number, density: number): number {
  return Math.max(0, Math.min(MAX_TREES, Math.floor((area * density) / 1000)));
}

/** How many houses to build for a wall area (m²) and a density (per 1000 m²). */
export function houseCount(area: number, density: number): number {
  return Math.ceil(Math.max(0, Math.min(MAX_HOUSES, (area * density) / 1000)));
}

/**
 * Uniform random frames on the wall, keeping a clearing of 8 m around the start
 * point (0, 0, 1).
 */
function landmarkPlacer(R: number, rho: number, rnd: () => number): () => S3.S3Isometry {
  const clearing = Math.cos(Math.min(Math.PI / 4, 8 / (R * Math.sin(rho))));
  return () => {
    let z = 2 * rnd() - 1;
    while (z > clearing) z = 2 * rnd() - 1;
    const a = 2 * Math.PI * rnd();
    const s = Math.sqrt(1 - z * z);
    const u: Vec3 = [s * Math.cos(a), s * Math.sin(a), z];
    const pose: WallPose = { u, t: norm3(cross(u, [0.3, 0.7, 0.2])), h: 0 };
    turn(pose, 2 * Math.PI * rnd());
    return wallFrame(pose, rho);
  };
}

/** Metres between the places of two frames in an S³ of radius R. */
const distanceIn =
  (R: number) =>
  (a: Mat4, b: Mat4): number =>
    R * S3.distance(S3.framePosition(a as S3.S3Isometry), S3.framePosition(b as S3.S3Isometry));

export class S3WorldCase implements Case {
  readonly knobs: readonly KnobDef[] = [
    {
      kind: "number",
      key: "R",
      hint: "Radius of the 3-sphere this world lives in.",
      basic: true,
      label: "Radius R (m)",
      min: 5,
      max: 200,
      step: 0.5,
      default: 15,
    },
    {
      kind: "number",
      key: "rho",
      hint: "Radius of the ground's sphere, as a fraction of πR. At 0.5 it is a great sphere and looks flat to the horizon.",
      primary: true,
      marks: [
        { label: "Bowl", value: 0.3 },
        { label: "Flat", value: 0.5 },
        { label: "Planet", value: 0.7 },
      ],
      label: "Sphere radius ρ (× πR)",
      min: 0.08,
      max: 0.98,
      step: 0.01,
      default: 0.62,
    },
    {
      kind: "number",
      key: "g",
      hint: "Gravity, pointing away from the sphere's centre. At 0 a jump never comes down.",
      label: "Gravity g (m/s²)",
      min: 0,
      max: 30,
      step: 0.1,
      default: 9.8,
    },
    {
      kind: "number",
      key: "crowd",
      basic: true,
      label: "Crowd size",
      min: 0,
      max: 200,
      step: 1,
      default: 40,
    },
    PEOPLE_KNOB,
    SCENERY_KNOB,
    ...GROUND_KNOBS,
    {
      kind: "number",
      key: "trees",
      basic: true,
      hint: "Trees per 1000 m² of ground, so a bigger world gets more of them at the same setting.",
      label: "Trees (per 1000 m²)",
      min: 0,
      max: 200,
      step: 1,
      default: TREE_DENSITY,
    },
    {
      kind: "number",
      key: "houses",
      basic: true,
      hint: "Houses per 1000 m² of ground, 40 at most. At 0 the view is open.",
      label: "Houses (per 1000 m²)",
      min: 0,
      max: 10,
      step: 0.5,
      default: HOUSE_DENSITY,
    },
    ...WALK_SPEED_KNOBS,
    {
      kind: "number",
      key: "camDistance",
      hint: "How far behind you the third-person camera floats.",
      visible: (v) => v.view !== "eye",
      label: "Camera distance (m)",
      min: 1.5,
      max: 20,
      step: 0.5,
      default: 5,
    },
    {
      kind: "select",
      key: "view",
      basic: true,
      label: "View",
      options: { "Third person": "third", "First person (eye)": "eye" },
      default: "third",
    },
    {
      kind: "boolean",
      key: "antipodal",
      hint: "Also draw the second image of everything, seen the long way round the sphere.",
      label: "Antipodal pass",
      default: true,
    },
    {
      kind: "number",
      key: "fog",
      visible: (v) => v.view !== "eye",
      folder: "Look",
      label: "Haze (per m)",
      min: 0,
      max: 0.1,
      step: 0.001,
      default: 0.006,
    },
    {
      kind: "number",
      key: "fogEye",
      visible: (v) => v.view === "eye",
      folder: "Look",
      label: "Haze (per m)",
      min: 0,
      max: 0.1,
      step: 0.001,
      // Off by default: from the eye you should see all the way round to your own back.
      default: 0,
    },
    { kind: "color", key: "fogColor", folder: "Look", label: "Sky colour", default: "#9cc4e8" },
    {
      kind: "number",
      key: "fov",
      folder: "Look",
      label: "Field of view (°)",
      min: 40,
      max: 120,
      step: 1,
      default: 70,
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
    title: "S³ world: people on the inner wall",
    summary:
      "A crowd walks on a sphere of radius ρ inside S³, with gravity pointing away from its centre. The ρ slider morphs the ground: below πR/2 it curves up like a bowl, at πR/2 it is a great sphere that looks flat to the horizon, and above it the same wall is the outside of a small planet.",
    tryThis: [
      "Drag Sphere radius ρ from Bowl through Flat to Planet.",
      "Press F to take off, fly up and look down at the world.",
      "Switch View to First person and look at the horizon.",
    ],
    credits: [ROCKETBOX, EZ_TREE],
  };

  controls(): ControlSet {
    return this.flying
      ? { mode: "fly", lines: [...FLY_LINES, { actions: ["toggleFly"], label: "land" }] }
      : { mode: "walk", lines: [...WALK.lines, { actions: ["toggleFly"], label: "take off" }] };
  }

  private renderer?: CurvedRenderer;
  private people?: PeopleLoader;
  private materials?: MaterialsLoader;
  private scenery?: SceneryLoader;
  private meadow?: MeadowDrawer;
  private terrain?: Terrain;
  private rocks: Shadow[] = [];
  private world: DrawItem[] = [];
  private pieces: PieceDraw[] = [];
  private piecesR = NaN;
  private meshKey = "";
  /** The simple houses and trees, and where the realistic ones stand. */
  private houses: DrawItem[] = [];
  private housed: Planted[] = [];
  private trees: DrawItem[] = [];
  private wooded: Planted[] = [];
  private treesKey = "";
  private k: KnobValues = {};
  private ctx?: CaseContext;
  private readonly rnd = seeded(42);
  private agents: Agent[] = [];
  private player: WallPose = { u: [0, 0, 1], t: [1, 0, 0], h: 0 };
  private heightM = 0;
  private vh = 0;
  private playerSpeed = 0;
  private playerPhase = 0;
  /** 0 standing … 1 walking, eased. */
  private playerWalk = 0;
  private playerPrevSpeed = 0;
  private time = 0;
  private readonly playerHair = new HairSpring();
  private readonly agentHair = new Map<Agent, HairSpring>();
  private flying = false;
  private flightFrame = identity() as S3.S3Isometry;
  private flightVel = [0, 0, 0];
  private camPitch = 0.35;

  init(ctx: CaseContext): void {
    this.ctx = ctx;
    const gpu = ctx.gpu;
    this.renderer = new CurvedRenderer(gpu, { curvature: 1 });
    this.people = new PeopleLoader(gpu, this.renderer);
    this.materials = new MaterialsLoader(gpu);
    this.scenery = new SceneryLoader(gpu, this.renderer, this.materials);
    this.meadow = new MeadowDrawer(gpu, this.renderer, this.materials);
  }

  private rebuild(R: number, rho: number, houseDensity: number, bumps?: number): void {
    const r = this.renderer!;
    for (const d of [...this.world, ...this.houses]) {
      r.destroyMesh(d.mesh);
      d.instances.destroy();
    }
    const add = (mesh: MeshData, w: InstanceWriter, to = this.world): void => {
      const instances = r.createInstances(w.count);
      instances.write(w.build());
      to.push({ mesh: r.createMesh(mesh), instances });
    };
    this.world = [];
    this.houses = [];

    if (bumps === undefined) {
      const ground = new InstanceWriter();
      ground.push(identity(), [0.33, 0.55, 0.3], MATERIAL_GRID);
      add(sphere(rho, 128, 256), ground);
    }

    // Sun at the centre: it lights the whole wall equally, day everywhere.
    if (rho * R > 4) {
      const sun = new InstanceWriter();
      sun.push(identity(), [1, 0.92, 0.7], MATERIAL_EMISSIVE);
      add(sphere(Math.min(1.5, 0.3 * rho * R) / R, 12, 18), sun);
    }

    // Landmarks, spread by area; trees are built on their own in rebuildTrees.
    const area = wallArea(R, rho);
    const rnd = seeded(9);
    const place = landmarkPlacer(R, rho, rnd);
    const walls = new InstanceWriter();
    const roofs = new InstanceWriter();
    const start = wallFrame({ u: [0, 0, 1], t: [1, 0, 0], h: 0 }, rho);
    const plot = { place, distance: distanceIn(R) };
    this.housed = plantHouses(houseCount(area, houseDensity), plot, start, seeded(21));
    const houses = this.housed.map((h) => column(h.frame, 3));
    this.terrain =
      bumps === undefined
        ? undefined
        : new Terrain(sphereChart(SPHERICAL, R, rho, spaceWaves), bumps, houses);
    this.groundCache = new SphereWall(rho, this.terrain);
    this.meadow!.setMesh(this.terrain?.mesh());
    for (const { frame: f } of this.housed) {
      walls.push(f, hsv(0.08 + 0.05 * rnd(), 0.25, 0.85), MATERIAL_LIT);
      roofs.push(f, hsv(0.02 * rnd(), 0.6, 0.55), MATERIAL_LIT);
    }
    add(houseWalls(4, 5, 2.6, R), walls, this.houses);
    add(houseRoof(4, 5, 2.6, R), roofs, this.houses);
    const rocks = new InstanceWriter();
    this.rocks = [];
    for (let i = 0; i < Math.min(150, area / 60); i++) {
      const f = this.stand(place());
      rocks.push(f, [0.55, 0.53, 0.5], MATERIAL_LIT);
      this.rocks.push(rockShadow(f));
    }
    add(rock(0.5 / R, seeded(3)), rocks);

    this.rebuildPieces(R);
  }

  /** The simple walkers' meshes depend on the scale alone, so a change of ρ leaves them be. */
  private rebuildPieces(R: number): void {
    if (R === this.piecesR) return;
    this.piecesR = R;
    const r = this.renderer!;
    for (const p of this.pieces) {
      r.destroyMesh(p.mesh);
      p.instances.destroy();
    }
    this.pieces = characterPieces.map((piece) => ({
      piece,
      mesh: r.createMesh(pieceMesh(piece, R)),
      instances: r.createInstances(201),
      data: new Float32Array(201 * FLOATS_PER_INSTANCE),
    }));
  }

  private syncCrowd(n: number, walkSpeed: number): void {
    while (this.agents.length < n)
      this.agents.push(spawnWalker(this.ground(), this.rnd, walkSpeed));
    if (this.agents.length > n) this.agents.length = n;
  }

  status(): string {
    const rho = this.k.rho as number;
    const shape = Math.abs(rho - 0.5) < 0.02 ? "flat" : rho < 0.5 ? "bowl" : "planet";
    const where = this.flying ? ` · ${this.heightM.toFixed(0)} m up` : "";
    return `ρ = ${rho.toFixed(2)} πR · ${shape}${where}`;
  }

  speed(): SpeedReadout {
    const speed = this.flying
      ? Math.hypot(...this.flightVel)
      : Math.hypot(this.playerSpeed, this.vh);
    return travelReadout(speed, this.k);
  }

  readonly poseVersion = 1;

  getPose(): string {
    if (this.flying) return encodeNumbers([1, ...this.flightFrame, this.camPitch]);
    const { u, t } = this.player;
    return encodeNumbers([0, ...u, ...t, this.heightM, this.camPitch]);
  }

  setPose(pose: string): boolean {
    const fly = decodeNumbers(pose, 18);
    if (fly && fly[0] === 1) {
      const f = parseFrame(SPHERICAL, fly.slice(1, 17));
      if (!f) return false;
      this.flightFrame = f as S3.S3Isometry;
      this.flightVel = [0, 0, 0];
      this.flying = true;
      this.camPitch = Math.max(-0.5, Math.min(1.3, fly[17]));
      return true;
    }
    const walk = decodeNumbers(pose, 9);
    if (!walk || walk[0] !== 0) return false;
    // A place on the wall and a heading along it: two directions that are not parallel.
    const axes = parseAxes([walk[4], walk[5], walk[6]], [walk[1], walk[2], walk[3]]);
    if (!axes) return false;
    const [, t, u] = axes;
    this.player = { u, t, h: 0 };
    this.heightM = Math.max(0, walk[7]);
    this.vh = 0;
    this.flying = false;
    this.camPitch = Math.max(-0.5, Math.min(1.3, walk[8]));
    return true;
  }

  /** Back to start (R). */
  reset(): void {
    this.resetPlayer();
  }

  private readonly reached: string[] = [];
  private shape: "bowl" | "flat" | "planet" | undefined;

  achieved(): string[] {
    return this.reached.splice(0);
  }

  /** Reports the ground becoming flat or a planet (each time it does, so a tour's morph does not use it up). */
  private watchShape(rho: number): void {
    const shape = Math.abs(rho - 0.5) < 0.02 ? "flat" : rho > 0.5 ? "planet" : "bowl";
    if (this.shape !== undefined && shape !== this.shape && shape !== "bowl")
      this.reached.push(shape);
    this.shape = shape;
  }

  private resetPlayer(): void {
    this.player = { u: [0, 0, 1], t: [1, 0, 0], h: 0 };
    this.heightM = 0;
    this.vh = 0;
    this.flying = false;
    this.camPitch = 0.35;
  }

  benchmark(): void {
    this.resetPlayer();
    this.agents = [];
    const rnd = seeded(1234);
    const n = this.k.crowd as number;
    for (let i = 0; i < n; i++)
      this.agents.push(spawnWalker(this.ground(), rnd, this.k.walkSpeed as number));
  }

  /** Trees have their own seed and draw list, so the trees knob rebuilds only them. */
  private rebuildTrees(R: number, rho: number, density: number): void {
    const r = this.renderer!;
    for (const d of this.trees) {
      r.destroyMesh(d.mesh);
      d.instances.destroy();
    }
    this.trees = [];
    this.wooded = [];
    const n = treeCount(wallArea(R, rho), density);
    if (n > 0) this.plant(n, R, rho);
    const shadows = [...this.housed, ...this.wooded].map(shadowOf);
    if (this.terrain) this.meadow!.setLook(this.terrain, [...shadows, ...this.rocks]);
  }

  private stand(frame: Mat4): Mat4 {
    return this.terrain?.stand(frame) ?? frame;
  }

  private plant(n: number, R: number, rho: number): void {
    const r = this.renderer!;
    const rnd = seeded(7);
    const place = landmarkPlacer(R, rho, rnd);
    const trunks = new InstanceWriter();
    const crowns = new InstanceWriter();
    const plot = { place, distance: distanceIn(R) };
    this.wooded = plantTrees(n, plot, this.housed, seeded(22)).map((t) => ({
      ...t,
      frame: this.stand(t.frame),
    }));
    for (const { frame: f } of this.wooded) {
      trunks.push(f, [0.4, 0.28, 0.18], MATERIAL_LIT);
      crowns.push(f, hsv(0.25 + 0.1 * rnd(), 0.6, 0.35 + 0.25 * rnd()), MATERIAL_LIT);
    }
    for (const [mesh, w] of [
      [treeTrunk(5, R), trunks],
      [treeCrown(5, R), crowns],
    ] as const) {
      const instances = r.createInstances(w.count);
      instances.write(w.build());
      this.trees.push({ mesh: r.createMesh(mesh), instances });
    }
  }

  update(dt: number, input: InputFrame, k: KnobValues): void {
    this.k = k;
    const R = k.R as number;
    const rho = (k.rho as number) * Math.PI;
    const houseDensity = (k.houses as number | undefined) ?? HOUSE_DENSITY;
    const bumps = bumpsOf(k);
    const key = `${R}|${rho}|${houseDensity}|${bumps}`;
    if (key !== this.meshKey) {
      this.rebuild(R, rho, houseDensity, bumps);
      this.meshKey = key;
    }
    const density = (k.trees as number | undefined) ?? TREE_DENSITY;
    const treesKey = `${key}|${density}`;
    if (treesKey !== this.treesKey) {
      this.rebuildTrees(R, rho, density);
      this.treesKey = treesKey;
    }
    this.syncCrowd(k.crowd as number, k.walkSpeed as number);
    this.time += dt;
    this.watchShape(k.rho as number);

    if (input.actions.has("toggleFly")) {
      if (this.flying) {
        // Drop: become a walker above the ground under us, and fall.
        this.player = this.ground().settle(this.flightFrame);
        this.heightM = Math.max(0, this.player.h * R);
        this.vh = 0;
        this.flying = false;
      } else {
        this.flightFrame = this.ground().bodyFrame(this.player);
        this.flightVel = [0, 4, 0];
        this.flying = true;
        this.reached.push("flew");
      }
    }

    const run = input.boost ? RUN_BOOST : 1;
    const g = k.g as number;
    if (this.flying) {
      let f = applyLook(this.flightFrame, input.look);
      const target = flyTarget(input, k.flySpeed as number);
      let landed: WallPose | undefined;
      substeps(dt, SIM_STEP, (h) => {
        if (landed) return;
        f = flyStep(f, this.flightVel, target, R, h);
        stepCrowd(this.ground(), this.agents, [], this.crowdParams(R), h, this.rnd);
        this.stepAgentHair(h);
        this.easeWalk(h);
        // Flying, the air stream blows the hair back.
        this.playerHair.step(h, 0.6 * this.flightVel[2], 0.6 * this.flightVel[0], 0);
        // Touching the ground lands, but not while still rising from a take-off: that starts
        // at height 0. Checked every step, so a fast dive cannot pass through the ground.
        const under = this.ground().settle(f);
        if (under.h <= 0 && this.flightVel[1] <= 0.5) landed = under;
      });
      this.flightFrame = S3.reorthonormalize(f);
      if (landed) {
        this.player = { ...landed, h: 0 };
        this.heightM = 0;
        this.vh = 0;
        this.flying = false;
      }
      return;
    }

    const [yaw, pitch] = input.look;
    turn(this.player, yaw);
    this.camPitch = Math.max(-0.5, Math.min(1.3, this.camPitch - pitch));
    const speed = (k.walkSpeed as number) * run;
    const [mr, mu, mf] = input.move;
    if (mu > 0 && this.heightM <= 0 && g > 0) this.vh = JUMP_SPEED;
    substeps(dt, SIM_STEP, (h) => {
      walk(this.player, (mf * speed * h) / R, (mr * speed * h) / R, rho);
      this.heightM += this.vh * h;
      this.vh -= g * h;
      if (this.heightM <= 0) {
        this.heightM = 0;
        this.vh = 0;
      }
      this.player.h = this.heightM / R;
      const moving = Math.hypot(mf, mr) * speed;
      this.playerSpeed = moving;
      this.playerPhase += (moving * h) / 0.7;
      this.easeWalk(h);
      const airborne = this.heightM > 0;
      const stride = airborne ? 0 : Math.min(1, moving / 1.4);
      this.playerHair.step(
        h,
        (moving - this.playerPrevSpeed) / h,
        (moving * yaw) / Math.max(dt, 1e-3),
        airborne ? 0 : bobAcceleration(this.playerPhase, stride, moving),
      );
      this.playerPrevSpeed = moving;
      stepCrowd(this.ground(), this.agents, [this.player], this.crowdParams(R), h, this.rnd);
      this.stepAgentHair(h);
    });
  }

  private stepAgentHair(h: number): void {
    for (const a of this.agents) {
      let spring = this.agentHair.get(a);
      if (!spring) {
        spring = new HairSpring();
        this.agentHair.set(a, spring);
      }
      const stride = Math.min(1, a.speed / 1.4);
      spring.step(h, 0, a.speed * a.turnRate, bobAcceleration(a.phase, stride, a.speed));
    }
    if (this.agentHair.size > this.agents.length * 2) {
      const live = new Set(this.agents);
      for (const a of this.agentHair.keys()) if (!live.has(a)) this.agentHair.delete(a);
    }
  }

  /** The pose the first-person camera rides on: still, if the viewer asked for less motion. */
  private eyePose(): CharacterPose {
    const pose = this.playerPose();
    return this.ctx?.settings.reduceMotion ? { ...pose, phase: 0, stride: 0, headPitch: 0 } : pose;
  }

  private easeWalk(h: number): void {
    const target = this.flying || this.heightM > 0 ? 0 : Math.min(1, this.playerSpeed / 1.4);
    this.playerWalk = easeWalk(this.playerWalk, target, h);
  }

  private playerMotion(): PlayerMotion {
    // In first person the avatar holds still too, or its face would swing past the camera.
    if (this.k.view === "eye" && this.ctx?.settings.reduceMotion)
      return { distance: 0, walk: 0, time: 0 };
    return {
      distance: this.playerPhase * METRES_PER_PHASE,
      walk: this.playerWalk,
      time: this.time,
    };
  }

  private playerPose(): CharacterPose {
    const stride = this.flying || this.heightM > 0 ? 0 : Math.min(1, this.playerSpeed / 1.4);
    return {
      phase: this.playerPhase,
      stride,
      headYaw: 0,
      headPitch: 0.04 * stride * Math.cos(2 * this.playerPhase),
      hairBack: this.playerHair.back,
      hairSide: this.playerHair.side,
    };
  }

  private agentPose(a: Agent): CharacterPose {
    const stride = Math.min(1, a.speed / 1.4);
    const t = this.time;
    const seed = a.hue * 100;
    const hair = this.agentHair.get(a);
    return {
      phase: a.phase,
      stride,
      // Idle glances: slow, irregular head turns, different for everyone.
      headYaw: 0.5 * Math.sin(0.31 * t + seed) * Math.sin(0.13 * t + 0.7 * seed),
      headPitch:
        0.05 + 0.04 * stride * Math.cos(2 * a.phase) + 0.08 * Math.sin(0.23 * t + 1.3 * seed),
      hairBack: hair?.back ?? 0,
      hairSide: hair?.side ?? 0,
    };
  }

  private crowdParams(R: number) {
    return { R, personal: 1.2 };
  }

  /** Made with the world; the smooth wall until then. */
  private groundCache?: SphereWall;
  private ground(): SphereWall {
    return (this.groundCache ??= new SphereWall((this.k.rho as number) * Math.PI));
  }

  private bodyFrame(): S3.S3Isometry {
    return this.flying ? this.flightFrame : this.ground().bodyFrame(this.player);
  }

  /** Third-person camera behind and above the player, pulled in so it never enters the ground. */
  private cameraFrame(): S3.S3Isometry {
    const R = this.k.R as number;
    const body = this.bodyFrame();
    if (this.k.view === "eye") {
      // At the character's eye, 1 cm in front of the face, as in gr_raytracer's self-portrait.
      // The camera rides on the head, so steps bob it and the gait nods it.
      const people = this.people?.get(this.k.people);
      if (people) {
        // The recorded walk moves the head; the view follows its place but not its turning.
        const [x, y, z] = people.eye(this.playerMotion());
        const eye = S3.compose(body, S3.translation(S3.tangentAtOrigin(x / R, y / R, z / R)));
        return S3.compose(eye, S3.axisRotation(2, 1, this.camPitch - 0.35));
      }
      const [x, y, z] = EYE_POINT;
      const head = S3.compose(body, partTransforms(this.eyePose(), R).head);
      const eye = S3.compose(head, S3.translation(S3.tangentAtOrigin(x / R, y / R, z / R)));
      return S3.compose(eye, S3.axisRotation(2, 1, this.camPitch - 0.35));
    }
    const pitch = this.flying ? 0.2 : this.camPitch;
    let dist = this.k.camDistance as number;
    for (let i = 0; i < 12; i++) {
      const cam = S3.compose(
        S3.compose(
          S3.compose(body, S3.translation(S3.tangentAtOrigin(0, EYE_HEIGHT / R, 0))),
          S3.axisRotation(2, 1, pitch),
        ),
        S3.translation(S3.tangentAtOrigin(0, 0, dist / R)),
      );
      if (this.ground().settle(cam).h * R > 0.4 || dist < 0.6) return cam;
      dist *= 0.8;
    }
    return body;
  }

  diagram(d: DiagramContext): void {
    const rho = (this.k.rho as number) * Math.PI;
    drawWorldDiagram(d, {
      body: this.bodyFrame(),
      camera: this.cameraFrame(),
      player: this.player,
      agents: this.agents,
      agentPositions: this.agents.map((a) => column(this.ground().bodyFrame(a.pose), 3)),
      rho,
      fovY: ((this.k.fov as number) * Math.PI) / 180,
    });
  }

  render(encoder: GPUCommandEncoder, target: RenderTarget): void {
    const r = this.renderer;
    if (!r || this.pieces.length === 0) return;
    const k = this.k;
    const R = k.R as number;
    const rho = (k.rho as number) * Math.PI;

    const view = S3.inverse(this.cameraFrame());
    const boost = boostOf(k);
    const from = { view, unit: R, curvature: 1, boost } as const;
    const scenery = this.scenery?.get(k.scenery);
    scenery?.set(from, [...this.housed, ...this.wooded]);
    const people = this.people?.get(k.people);
    people?.set(
      from,
      { places: [{ frame: this.bodyFrame() }], motion: this.playerMotion() },
      this.agents.map((a) => ({
        places: [{ frame: this.ground().bodyFrame(a.pose) }],
        distance: a.phase * METRES_PER_PHASE,
      })),
    );

    // Simple character instances, unless everyone is realistic: player first, then the crowd.
    const bodies: { frame: S3.S3Isometry; pose: CharacterPose; agent?: Agent }[] = people
      ? []
      : [
          { frame: this.bodyFrame(), pose: this.playerPose() },
          ...this.agents.map((a) => ({
            frame: this.ground().bodyFrame(a.pose),
            pose: this.agentPose(a),
            agent: a,
          })),
        ];
    const poses = bodies.map((b) => partTransforms(b.pose, R));
    for (const p of this.pieces) {
      bodies.forEach((b, i) => {
        const m = S3.compose(b.frame, poses[i][p.piece.part]);
        const off = i * FLOATS_PER_INSTANCE;
        p.data.set(m, off);
        const c = agentColour(p.piece, b.agent?.hue);
        p.data.set([c[0], c[1], c[2], MATERIAL_LIT], off + 16);
      });
      p.instances.write(p.data, bodies.length);
    }

    const meadow = this.meadow!.set([{ m: identity(), brightness: 1 }], {
      space: SPHERICAL,
      unit: R,
      radius: Math.PI,
    });
    const s = Math.sin(rho);
    r.render(
      encoder,
      target,
      {
        view,
        fovY: ((k.fov as number) * Math.PI) / 180,
        radius: R,
        time: 0,
        fogColor: hexToRgb(k.fogColor as string),
        fogDensity: (k.view === "eye" ? k.fogEye : k.fog) as number,
        // Scaled by sin²ρ so the ground is equally bright for every ρ.
        lamp: {
          position: transformVec(view, CENTRE),
          color: [0.95 * s * s, 0.9 * s * s, 0.8 * s * s],
        },
        lampFloor: 0.6 * s * s,
        headlight: 0.15,
        ambient: 0.22,
        figureFill: 0.3,
        antipodal: k.antipodal as boolean,
        boost,
      },
      [
        ...meadow.items,
        ...this.world,
        ...(scenery ? [] : [...this.houses, ...this.trees]),
        ...this.pieces.map((p) => ({ mesh: p.mesh, instances: p.instances })),
      ],
      undefined,
      [
        ...meadow.drawers,
        ...(scenery ? [scenery.drawer] : []),
        ...(people ? this.people!.drawers : []),
      ],
    );
  }

  dispose(): void {
    this.people?.dispose();
    this.scenery?.dispose();
    this.meadow?.dispose();
    this.materials?.dispose();
    this.renderer?.dispose();
    for (const d of this.world) d.instances.destroy();
    for (const d of [...this.houses, ...this.trees]) d.instances.destroy();
    for (const p of this.pieces) p.instances.destroy();
  }
}
