import { STATIC_BOOST_KNOBS, boostOf } from "../observer-boost";
import { travelReadout } from "../speed-readout";
import { type Sight, sightTest } from "../closed/cover";
import { RUN_BOOST, WALK_SPEED_KNOBS, easeVelocity, flyTarget } from "../../shell/motion";
import { applyLook } from "../s3-flight/flight-step";
import { decodeNumbers, encodeNumbers } from "../../shell/url-state";
import { type About, type ControlSet, FLY_LINES, WALK } from "../../shell/controls";
import { agentColour, bobAcceleration } from "../../character/appearance";
import {
  type CharacterPiece,
  type CharacterPose,
  EYE_POINT,
  HairSpring,
  characterPieces,
  coarsePiece,
  partTransforms,
  pieceMesh,
} from "../../character/character";
import { FrameGround, type FramePose, type Surface } from "../../ground/frame-ground";
import { METRES_PER_PHASE, type Walker, seeded, spawnWalker, stepCrowd } from "../../ground/ground";
import { GROUND_KNOBS, MeadowDrawer } from "../../ground/meadow";
import type { Shadow, Terrain } from "../../ground/terrain";
import { MaterialsLoader } from "../../scenery/materials";
import { PEOPLE_KNOB, PeopleLoader, type PlayerMotion, easeWalk } from "../../people/people";
import { type Planted, SCENERY_KNOB, SceneryLoader } from "../../scenery/scenery";
import { type Mat4, column, determinant, identity, multiply, transformVec } from "../../math/mat4";
import * as S3 from "../../math/s3";
import type { Vec4 } from "../../math/vec4";
import { FLOATS_PER_VERTEX, type MeshData } from "../../render/curved/mesh-data";
import type { Space } from "../../math/space";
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
import { FixedStep } from "../../shell/fixed-step";
import type { InputFrame } from "../../shell/input";
import { legend, title } from "../../render/diagram";

const EYE_HEIGHT = 1.6;
/** Simple figures from this far on (m) are drawn with fewer triangles, in cells this large (m). */
const COARSE = { from: 16, cell: 0.09 };
const JUMP_SPEED = 4.5;
export const MAX_CROWD = 120;

/** Things placed once per fundamental domain and drawn in every copy. */
export interface Prop {
  readonly mesh: MeshData;
  readonly models: readonly Mat4[];
  readonly colours: readonly (readonly number[])[];
  readonly material: number;
  /** Stands in for a planted thing: not drawn where the realistic scenery is. */
  readonly simple?: boolean;
  /**
   * Drawn only where it is at least `from` and less than `to` from the camera, by the size
   * of |xyz| (metres in flat space).
   */
  readonly range?: { readonly from: number; readonly to: number };
}

/** A copy of the domain in camera coordinates. */
export interface PlacedCopy {
  readonly m: Mat4;
  readonly brightness: number;
}

/** What a ground world needs from its case: geometry, copies to draw, props, light. */
export interface WorldSetup {
  readonly surface: Surface;
  /** Metres per unit of the space. */
  readonly unit: number;
  /** The copies to draw for a camera that sees `sight.view`, as view · g, with their brightness. */
  copies(sight: Omit<Sight, "distance">): readonly PlacedCopy[];
  readonly props: readonly Prop[];
  /** The bumpy ground, unless the smooth one is among the props. */
  readonly terrain?: Terrain;
  /** What darkens that ground. */
  readonly shadows: readonly Shadow[];
  /** Trees and houses, placed like the props. */
  readonly planted: readonly Planted[];
  readonly lamp?: { position: Vec4; colour: readonly [number, number, number] };
  /** Geodesic distance (units) of the far plane. */
  readonly maxDistance: number;
  /** Light lost per unit of distance, and the distance at which all has faded into the fog. */
  readonly dimming?: number;
  readonly endDistance?: number;
  /** Height (units) past which a body is wrapped through the domain's top or bottom. */
  readonly wrapHeight: number;
  /** Flat coordinates of a point on the ground, for the diagram, and the domain's side. */
  coords(p: Vec4): [number, number];
  readonly size: number;
  readonly diagramTitle: string;
  /** Draws on the map of the domain, below the people; `toScreen` takes flat coordinates. */
  readonly drawMap?: (
    ctx: CanvasRenderingContext2D,
    toScreen: (c: [number, number]) => [number, number],
  ) => void;
  /** The player's frame at the start (on the ground), and the pitch of the camera there. */
  readonly start: Mat4;
  readonly startPitch?: number;
}

interface PieceDraw {
  piece: CharacterPiece;
  far: boolean;
  mesh: GpuMesh;
  instances: InstanceSet;
  data: Float32Array;
}

interface PropDraw {
  prop: Prop;
  /** Everything in the mesh is within this distance (units) of its origin. */
  radius: number;
  mesh: GpuMesh;
  instances: InstanceSet;
  data: Float32Array;
}

/** The largest distance of a vertex from the mesh's origin. */
function meshRadius({ vertices: v }: MeshData, space: Space): number {
  let r = 0;
  for (let i = 0; i < v.length; i += FLOATS_PER_VERTEX)
    r = Math.max(r, space.distanceFromOrigin(v.subarray(i, i + 4) as unknown as Vec4));
  return r;
}

/** Where a thing is in one copy of the world, in camera coordinates. */
interface Placement {
  readonly frame: Mat4;
  readonly brightness: number;
}

function inRange({ range }: Prop, m: Mat4): boolean {
  if (!range) return true;
  const d = Math.hypot(m[12], m[13], m[14]);
  return d >= range.from && d < range.to;
}

/** `data`, or a larger array if it cannot hold `count` instances. */
function withRoom(data: Float32Array, count: number): Float32Array {
  const need = count * FLOATS_PER_INSTANCE;
  return data.length >= need ? data : new Float32Array(Math.ceil(1.5 * need));
}

export function hexToRgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
}

/** Knobs every ground world has. */
export function walkKnobs(defaults: { fog: number; fogColor: string; crowd: number }): KnobDef[] {
  return [
    {
      kind: "number",
      key: "g",
      hint: "Gravity. At 0 a jump never comes down.",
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
      hint: "People in each copy of the cell.",
      label: "Crowd size (per domain)",
      min: 0,
      max: MAX_CROWD,
      step: 1,
      default: defaults.crowd,
    },
    PEOPLE_KNOB,
    SCENERY_KNOB,
    ...GROUND_KNOBS,
    ...WALK_SPEED_KNOBS,
    {
      kind: "select",
      key: "view",
      label: "View",
      options: { "Third person": "third", "First person (eye)": "eye" },
      default: "third",
    },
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
      kind: "number",
      key: "fog",
      folder: "Look",
      label: "Haze (per m)",
      min: 0,
      max: 0.1,
      step: 0.001,
      default: defaults.fog,
    },
    {
      kind: "color",
      key: "fogColor",
      folder: "Look",
      label: "Sky colour",
      default: defaults.fogColor,
    },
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
}

/**
 * Walking on a homogeneous ground in E³ or H³, closed up by a lattice: the player, a
 * computer-controlled crowd, and props, all drawn once per copy of the domain. The geometry
 * comes from a Surface (src/ground/frame-ground.ts); subclasses only describe their world.
 */
export abstract class GroundWalkCase implements Case {
  abstract readonly knobs: readonly KnobDef[];
  abstract readonly about: About;
  /** How far houses reach into the ground (m); undefined for the usual depth. */
  protected readonly footing?: number;
  /** The curvature K of the space, whatever the settings. */
  protected abstract readonly curvature: Space["curvature"];
  controls(): ControlSet {
    return this.flying
      ? { mode: "fly", lines: [...FLY_LINES, { actions: ["toggleFly"], label: "land" }] }
      : { mode: "walk", lines: [...WALK.lines, { actions: ["toggleFly"], label: "take off" }] };
  }

  /** Flying (F): a free frame moved by the space's own translations, wrapped by the lattice. */
  private flying = false;
  private flightFrame: Mat4 = identity();
  private flightVel = [0, 0, 0];

  private toggleFlight(): void {
    const ground = this.ground!;
    if (this.flying) {
      // Drop: back to a walker above the ground under us, falling.
      this.player = ground.fromBody(this.flightFrame);
      this.heightM = Math.max(0, this.player.h * this.world!.unit);
      this.vh = 0;
      this.flying = false;
    } else {
      this.flightFrame = ground.bodyFrame(this.player);
      this.flightVel = [0, 4, 0];
      this.flying = true;
      this.reached.push("flew");
    }
  }

  private fly(dt: number, input: InputFrame, k: KnobValues): void {
    const w = this.world!;
    const ground = this.ground!;
    const space = w.surface.space;
    const R = w.unit;
    let f = applyLook(this.flightFrame as S3.S3Isometry, input.look) as Mat4;
    const target = flyTarget(input, k.flySpeed as number);
    let landed: { frame: Mat4; h: number } | undefined;
    this.sim.advance(dt, (h) => {
      if (landed) return;
      easeVelocity(this.flightVel, target, h);
      const [vr, vu, vf] = this.flightVel;
      f = multiply(f, space.translation((vr * h) / R, (vu * h) / R, (-vf * h) / R));
      f = multiply(w.surface.wrap(f), f);
      this.playerWalk = easeWalk(this.playerWalk, 0, h);
      stepCrowd(ground, this.agents, [], { R, personal: 1.2 }, h, this.rnd);
      this.playerHair.step(h, 0.6 * this.flightVel[2], 0.6 * this.flightVel[0], 0);
      // Touching the ground from above lands. Checked every step, so a fast dive cannot
      // pass through the floor between two frames.
      const s = ground.settle(f);
      if (s.h <= 0 && s.h > -0.5 / R && this.flightVel[1] <= 0.5) landed = s;
    });
    this.flightFrame = space.reorthonormalize(f);
    if (landed) {
      this.player = { frame: landed.frame, h: 0 };
      this.heightM = 0;
      this.vh = 0;
      this.flying = false;
    }
  }
  /** Knob values that change the world's geometry (a rebuild). */
  protected abstract setupKey(k: KnobValues): string;
  protected abstract setup(k: KnobValues): WorldSetup;

  protected k: KnobValues = {};
  private ctx?: CaseContext;
  private renderer?: CurvedRenderer;
  private people?: PeopleLoader;
  private materials?: MaterialsLoader;
  private scenery?: SceneryLoader;
  private meadow?: MeadowDrawer;
  /** How far the bumpy ground reaches from its middle (units). */
  private groundRadius = 0;
  private world?: WorldSetup;
  private ground?: FrameGround;
  private key = "";
  private pieces: PieceDraw[] = [];
  private props: PropDraw[] = [];
  private readonly sim = new FixedStep(1 / 60);
  private readonly rnd = seeded(42);
  private agents: Walker<FramePose>[] = [];
  private player: FramePose = { frame: identity(), h: 0 };
  private heightM = 0;
  private vh = 0;
  private playerSpeed = 0;
  private playerPhase = 0;
  /** 0 standing … 1 walking, eased. */
  private playerWalk = 0;
  private playerPrevSpeed = 0;
  private camPitch = 0.35;
  private time = 0;
  private readonly playerHair = new HairSpring();
  private readonly agentHair = new Map<Walker<FramePose>, HairSpring>();

  init(ctx: CaseContext): void {
    this.ctx = ctx;
    const gpu = ctx.gpu;
    this.renderer = new CurvedRenderer(gpu, { curvature: this.curvature });
    this.people = new PeopleLoader(gpu, this.renderer);
    this.materials = new MaterialsLoader(gpu);
    this.scenery = new SceneryLoader(gpu, this.renderer, this.materials, this.footing);
    this.meadow = new MeadowDrawer(gpu, this.renderer, this.materials);
  }

  private rebuild(): void {
    const r = this.renderer!;
    for (const d of [...this.pieces, ...this.props]) {
      r.destroyMesh(d.mesh);
      d.instances.destroy();
    }
    const w = this.setup(this.k);
    this.world = w;
    this.ground = new FrameGround(w.surface, w.terrain);
    const groundMesh = w.terrain?.mesh();
    this.groundRadius = groundMesh ? meshRadius(groundMesh, w.surface.space) : 0;
    this.meadow!.setMesh(groundMesh);
    if (w.terrain) this.meadow!.setLook(w.terrain, w.shadows);
    this.props = w.props.map((prop) => ({
      prop,
      radius: meshRadius(prop.mesh, w.surface.space),
      mesh: r.createMesh(prop.mesh),
      instances: r.createInstances(prop.models.length),
      data: new Float32Array(0),
    }));
    this.pieces = [false, true].flatMap((far) =>
      characterPieces.map((piece) => ({
        piece,
        far,
        mesh: r.createMesh(
          pieceMesh(far ? coarsePiece(piece, COARSE.cell) : piece, w.unit, w.surface.space),
        ),
        instances: r.createInstances(),
        data: new Float32Array(0),
      })),
    );
    this.agents = [];
    this.resetPlayer();
  }

  private walked = 0;
  private handed = 1;
  private readonly news: string[] = [];

  status(): string {
    const mirrored = this.handed < 0 ? " · mirrored" : "";
    const flying = this.flying ? " · flying" : "";
    return `Walked ${this.walked.toFixed(0)} m${flying}${mirrored}`;
  }

  speed(): SpeedReadout {
    const speed = this.flying
      ? Math.hypot(...this.flightVel)
      : Math.hypot(this.playerSpeed, this.vh);
    return travelReadout(speed, this.k);
  }

  events(): string[] {
    return this.news.splice(0);
  }

  protected readonly reached: string[] = [];
  achieved(): string[] {
    return this.reached.splice(0);
  }

  /** In a mirror-glued floor, notice when the player comes back as their mirror image. */
  private watchHandedness(): void {
    const h = Math.sign(determinant(this.player.frame)) || 1;
    if (h === this.handed) return;
    this.handed = h;
    if (h < 0) this.reached.push("mirrored");
    this.news.push(
      h < 0
        ? "You came back mirrored: your left and right are swapped compared with the start."
        : "Mirrored twice: you are the right way round again.",
    );
  }

  readonly poseVersion = 1;

  getPose(): string {
    if (this.flying) return encodeNumbers([1, ...this.flightFrame, 0, this.camPitch]);
    return encodeNumbers([0, ...this.player.frame, this.heightM, this.camPitch]);
  }

  setPose(pose: string): boolean {
    const all = decodeNumbers(pose, 19);
    if (!all || !this.ground || !this.world) return false;
    if (all[0] === 1) {
      const f = this.world.surface.space.reorthonormalize(Float64Array.from(all.slice(1, 17)));
      if (!f.every(Number.isFinite)) return false;
      this.flightFrame = f;
      this.flightVel = [0, 0, 0];
      this.flying = true;
      this.camPitch = Math.max(-0.5, Math.min(1.3, all[18]));
      return true;
    }
    this.flying = false;
    const xs = all.slice(1);
    const frame = this.world.surface.space.reorthonormalize(Float64Array.from(xs.slice(0, 16)));
    if (!frame.every(Number.isFinite)) return false;
    // Walking poses stand on or above the floor.
    const player = this.ground.fromBody(
      this.ground.bodyFrame({ frame, h: Math.max(0, xs[16]) / this.world.unit }),
    );
    if (!player.frame.every(Number.isFinite)) return false;
    this.player = player;
    // Rounding may leave the feet a hair below the ground, and from there you would fall for ever.
    this.heightM = Math.max(0, this.player.h * this.world.unit);
    this.camPitch = Math.max(-0.5, Math.min(1.3, xs[17]));
    this.handed = Math.sign(determinant(this.player.frame)) || 1;
    return true;
  }

  /** Back to start (R). */
  reset(): void {
    this.resetPlayer();
  }

  private resetPlayer(): void {
    this.player = { frame: this.world ? this.world.start.slice() : identity(), h: 0 };
    this.heightM = 0;
    this.vh = 0;
    this.camPitch = this.world?.startPitch ?? 0.35;
    this.walked = 0;
    this.flying = false;
    this.handed = Math.sign(determinant(this.player.frame)) || 1;
  }

  benchmark(): void {
    this.resetPlayer();
    this.agents = [];
    const rnd = seeded(1234);
    for (let i = 0; i < (this.k.crowd as number); i++)
      this.agents.push(spawnWalker(this.ground!, rnd, this.k.walkSpeed as number));
  }

  update(dt: number, input: InputFrame, k: KnobValues): void {
    this.k = k;
    const key = this.setupKey(k);
    if (key !== this.key) {
      this.key = key;
      this.rebuild();
    }
    const w = this.world!;
    const ground = this.ground!;
    const R = w.unit;
    const n = k.crowd as number;
    while (this.agents.length < n)
      this.agents.push(spawnWalker(ground, this.rnd, k.walkSpeed as number));
    if (this.agents.length > n) this.agents.length = n;
    this.time += dt;

    if (input.actions.has("toggleFly")) this.toggleFlight();
    if (this.flying) {
      this.fly(dt, input, k);
      return;
    }

    const [yaw, pitch] = input.look;
    ground.turn(this.player, yaw);
    this.camPitch = Math.max(-0.5, Math.min(1.3, this.camPitch - pitch));
    const run = input.boost ? RUN_BOOST : 1;
    const g = k.g as number;
    const speed = (k.walkSpeed as number) * run;
    const [mr, mu, mf] = input.move;
    if (mu > 0 && this.heightM <= 0 && g > 0) this.vh = JUMP_SPEED;
    if (mu > 0 && g === 0) this.vh = Math.min(this.vh + 4 * dt, 3);
    this.sim.advance(dt, (h) => {
      ground.walk(this.player, (mf * speed * h) / R, (mr * speed * h) / R);
      const before = this.heightM;
      this.heightM += this.vh * h;
      this.vh -= g * h;
      // Land when coming down onto the ground from above.
      if (this.heightM <= 0 && before >= 0 && this.vh <= 0) {
        this.heightM = 0;
        this.vh = 0;
      }
      this.player.h = this.heightM / R;
      // Through the top (or bottom) of a closed universe: back in through the other side.
      if (Math.abs(this.player.h) > w.wrapHeight) {
        this.player = ground.fromBody(ground.bodyFrame(this.player));
        this.heightM = this.player.h * R;
      }
      const moving = Math.hypot(mf, mr) * speed;
      this.walked += moving * h;
      this.playerSpeed = moving;
      this.playerPhase += (moving * h) / METRES_PER_PHASE;
      const airborne = this.heightM !== 0;
      const stride = airborne ? 0 : Math.min(1, moving / 1.4);
      this.playerWalk = easeWalk(this.playerWalk, stride, h);
      this.playerHair.step(
        h,
        (moving - this.playerPrevSpeed) / h,
        (moving * yaw) / Math.max(dt, 1e-3),
        airborne ? 0 : bobAcceleration(this.playerPhase, stride, moving),
      );
      this.playerPrevSpeed = moving;
      stepCrowd(ground, this.agents, [this.player], { R, personal: 1.2 }, h, this.rnd);
      for (const a of this.agents) {
        let spring = this.agentHair.get(a);
        if (!spring) {
          spring = new HairSpring();
          this.agentHair.set(a, spring);
        }
        const st = Math.min(1, a.speed / 1.4);
        spring.step(h, 0, a.speed * a.turnRate, bobAcceleration(a.phase, st, a.speed));
      }
    });
    this.watchHandedness();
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
    const stride = this.flying || this.heightM !== 0 ? 0 : Math.min(1, this.playerSpeed / 1.4);
    return {
      phase: this.playerPhase,
      stride,
      headYaw: 0,
      headPitch: 0.04 * stride * Math.cos(2 * this.playerPhase),
      hairBack: this.playerHair.back,
      hairSide: this.playerHair.side,
    };
  }

  private agentPose(a: Walker<FramePose>): CharacterPose {
    const stride = Math.min(1, a.speed / 1.4);
    const t = this.time;
    const seed = a.hue * 100;
    const hair = this.agentHair.get(a);
    return {
      phase: a.phase,
      stride,
      headYaw: 0.5 * Math.sin(0.31 * t + seed) * Math.sin(0.13 * t + 0.7 * seed),
      headPitch:
        0.05 + 0.04 * stride * Math.cos(2 * a.phase) + 0.08 * Math.sin(0.23 * t + 1.3 * seed),
      hairBack: hair?.back ?? 0,
      hairSide: hair?.side ?? 0,
    };
  }

  /** Third person behind and above, pulled in so it stays above the ground; or at the eye. */
  private cameraFrame(): Mat4 {
    const w = this.world!;
    const space = w.surface.space;
    const R = w.unit;
    if (this.flying) {
      const eye = multiply(this.flightFrame, space.translation(0, EYE_HEIGHT / R, 0));
      const people = this.people?.get(this.k.people);
      if (this.k.view === "eye" && people) {
        const [x, y, z] = people.eye(this.playerMotion());
        return multiply(this.flightFrame, space.translation(x / R, y / R, z / R));
      }
      if (this.k.view === "eye") return eye;
      return multiply(eye, space.translation(0, 0.3 / R, (this.k.camDistance as number) / R));
    }
    const body = this.ground!.bodyFrame(this.player);
    if (this.k.view === "eye") {
      const people = this.people?.get(this.k.people);
      if (people) {
        // The recorded walk moves the head; the view follows its place but not its turning.
        const [x, y, z] = people.eye(this.playerMotion());
        const eye = multiply(body, space.translation(x / R, y / R, z / R));
        return multiply(eye, S3.axisRotation(2, 1, this.camPitch - 0.35));
      }
      const [x, y, z] = EYE_POINT;
      const head = multiply(body, partTransforms(this.eyePose(), R, space).head);
      const eye = multiply(head, space.translation(x / R, y / R, z / R));
      return multiply(eye, S3.axisRotation(2, 1, this.camPitch - 0.35));
    }
    let dist = this.k.camDistance as number;
    for (let i = 0; i < 12; i++) {
      const cam = multiply(
        multiply(
          multiply(body, space.translation(0, EYE_HEIGHT / R, 0)),
          S3.axisRotation(2, 1, this.camPitch),
        ),
        space.translation(0, 0, dist / R),
      );
      if (this.ground!.settle(cam).h * R > 0.4 || dist < 0.6) return cam;
      dist *= 0.8;
    }
    return body;
  }

  /** For `render`: only the last column is in use. */
  private readonly foot = identity();
  /** Matrices that `render` uses again every frame. */
  private readonly frames: Mat4[] = [];

  render(encoder: GPUCommandEncoder, target: RenderTarget): void {
    const r = this.renderer;
    const w = this.world;
    if (!r || !w) return;
    const k = this.k;
    const space = w.surface.space;
    const R = w.unit;
    const ground = this.ground!;
    const view = space.inverse(this.cameraFrame());
    const fovY = ((k.fov as number) * Math.PI) / 180;
    // view · g composed in f64 once per copy; then · model per instance, also in f64.
    const boost = boostOf(k);
    const sight = { view, fovY, aspect: target.width / target.height, boost };
    const placed = w.copies(sight);
    // Leave out each thing that is out of sight.
    const seenWithin = (radius: number): ((m: Mat4) => boolean) => {
      const test = sightTest(space, { ...sight, distance: w.endDistance ?? Infinity }, radius);
      return (m) => test(m[12], m[13], m[14]);
    };
    let used = 0;
    /**
     * The places in camera coordinates of a thing in all copies in which it is in sight. Most are
     * not, so this looks at where the thing stands before it works out the whole matrix. The
     * matrices hold until the next frame.
     */
    const placesOf = (frame: Mat4, seen: (m: Mat4) => boolean): Placement[] => {
      const out: Placement[] = [];
      for (const { m: v, brightness } of placed) {
        for (let row = 0; row < 3; row++)
          this.foot[12 + row] =
            v[row] * frame[12] +
            v[4 + row] * frame[13] +
            v[8 + row] * frame[14] +
            v[12 + row] * frame[15];
        if (!seen(this.foot)) continue;
        const to = (this.frames[used] ??= identity());
        used++;
        out.push({ frame: multiply(v, frame, to), brightness });
      }
      return out;
    };
    const viewCopies = placed.map((c) => c.m);
    const dims = placed.map((c) => c.brightness);

    const from = { view: identity(), unit: R, curvature: space.curvature, boost };
    const scenery = this.scenery?.get(k.scenery);
    if (scenery) {
      const seen = seenWithin(9 / R);
      scenery.set(
        from,
        w.planted.flatMap(({ look, frame }) => placesOf(frame, seen).map((p) => ({ look, ...p }))),
      );
    }
    const props = this.props.filter((p) => !(scenery && p.prop.simple));
    for (const p of props) {
      let i = 0;
      p.data = withRoom(p.data, viewCopies.length * p.prop.models.length);
      const seen = seenWithin(p.radius);
      p.prop.models.forEach((model, j) => {
        const col = p.prop.colours[j];
        for (const { frame, brightness } of placesOf(model, seen)) {
          if (!inRange(p.prop, frame)) continue;
          const off = i++ * FLOATS_PER_INSTANCE;
          p.data.set(frame, off);
          for (let a = 0; a < 3; a++) p.data[off + 16 + a] = col[a] * brightness;
          p.data[off + 19] = p.prop.material;
        }
      });
      p.instances.write(p.data, i);
    }

    const seenGround = seenWithin(this.groundRadius);
    const meadow = this.meadow!.set(
      placed.filter((c) => seenGround(c.m)),
      { space, unit: R, radius: this.groundRadius },
    );

    const you = this.flying ? this.flightFrame : ground.bodyFrame(this.player);
    const people = this.people?.get(k.people);
    const personSeen = seenWithin(2.5 / R);
    // Everyone, once per copy of the domain, already in camera coordinates.
    const places = (frame: Mat4): Placement[] => placesOf(frame, personSeen);
    people?.set(
      from,
      { places: places(you), motion: this.playerMotion() },
      this.agents.map((a) => ({
        places: places(ground.bodyFrame(a.pose)),
        distance: a.phase * METRES_PER_PHASE,
      })),
    );

    const bodies: { frame: Mat4; pose: CharacterPose; hue?: number }[] = people
      ? []
      : [
          { frame: you, pose: this.playerPose() },
          ...this.agents.map((a) => ({
            frame: ground.bodyFrame(a.pose),
            pose: this.agentPose(a),
            hue: a.hue,
          })),
        ];
    const poses = bodies.map((b) => partTransforms(b.pose, R, space));
    /** For each body and copy: not in sight, near or far. */
    const seen = bodies.map((b) =>
      viewCopies.map((v) => {
        const m = multiply(v, b.frame);
        if (!personSeen(m)) return undefined;
        const metres = space.distanceFromOrigin(column(m, 3)) * R;
        return metres < COARSE.from ? "near" : "far";
      }),
    );
    for (const p of this.pieces) {
      let i = 0;
      const models = bodies.map((b, j) => multiply(b.frame, poses[j][p.piece.part]));
      const colours = bodies.map((b) => agentColour(p.piece, b.hue));
      p.data = withRoom(p.data, viewCopies.length * bodies.length);
      for (let c = 0; c < viewCopies.length; c++)
        for (let j = 0; j < bodies.length; j++) {
          if (seen[j][c] !== (p.far ? "far" : "near")) continue;
          const off = i++ * FLOATS_PER_INSTANCE;
          p.data.set(multiply(viewCopies[c], models[j]), off);
          const col = colours[j];
          p.data.set([col[0] * dims[c], col[1] * dims[c], col[2] * dims[c], 0], off + 16);
        }
      p.instances.write(p.data, i);
    }

    r.render(
      encoder,
      target,
      {
        view: identity(),
        fovY,
        radius: R,
        time: this.time,
        fogColor: hexToRgb(k.fogColor as string),
        fogDensity: k.fog as number,
        dimming: w.dimming,
        endDistance: w.endDistance,
        lamp: w.lamp && {
          position: transformVec(view, w.lamp.position),
          color: w.lamp.colour,
          atInfinity: true,
        },
        headlight: 0.25,
        ambient: 0.3,
        figureFill: 0.2,
        antipodal: false,
        curvature: space.curvature,
        maxDistance: w.maxDistance,
        boost,
      },
      [
        ...meadow.items,
        ...[...props, ...this.pieces].map((d): DrawItem => ({
          mesh: d.mesh,
          instances: d.instances,
        })),
      ],
      undefined,
      [
        ...meadow.drawers,
        ...(scenery ? [scenery.drawer] : []),
        ...(people ? this.people!.drawers : []),
      ],
    );
  }

  /** A map of the domain from above: the crowd, you, and where you look. */
  diagram(d: DiagramContext): void {
    const w = this.world;
    if (!w) return;
    const { ctx, width, height } = d;
    title(ctx, w.diagramTitle);
    const side = Math.min(width, height - 60) - 20;
    const x0 = (width - side) / 2,
      y0 = 28;
    const pos = (m: Mat4): Vec4 => [m[12], m[13], m[14], m[15]] as unknown as Vec4;
    const f = this.player.frame;
    const step = 0.05 * w.size;
    const at = (x: number, z: number) =>
      w.coords(pos(multiply(f, w.surface.space.translation(x, 0, z))));
    // Seen from above, your right lies clockwise of where you face. The flat coordinates of
    // some floors come out seen from below; mirror those, or a right turn shows as a left one.
    const [p0, ahead, right] = [at(0, 0), at(0, -step), at(step, 0)];
    const turn = (ahead[0] - p0[0]) * (right[1] - p0[1]) - (ahead[1] - p0[1]) * (right[0] - p0[0]);
    const sx = turn < 0 ? -1 : 1;
    const toScreen = (c: [number, number]): [number, number] => [
      x0 + ((sx * c[0]) / w.size + 0.5) * side,
      y0 + (c[1] / w.size + 0.5) * side,
    ];
    ctx.fillStyle = "#0b0f1a";
    ctx.strokeStyle = "#3a4660";
    ctx.fillRect(x0, y0, side, side);
    ctx.strokeRect(x0, y0, side, side);
    w.drawMap?.(ctx, toScreen);
    for (const a of this.agents) {
      const [x, y] = toScreen(w.coords(pos(a.pose.frame)));
      ctx.fillStyle = "rgba(160,200,255,0.85)";
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, 2 * Math.PI);
      ctx.fill();
    }
    const [px, py] = toScreen(p0);
    const [ax, ay] = toScreen(ahead);
    const dx = ax - px,
      dy = ay - py;
    const l = Math.hypot(dx, dy) || 1;
    ctx.strokeStyle = "#ffd25a";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + (14 * dx) / l, py + (14 * dy) / l);
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.fillStyle = "#ff7a50";
    ctx.beginPath();
    ctx.arc(px, py, 4.5, 0, 2 * Math.PI);
    ctx.fill();
    legend(ctx, 10, height - 22, [
      ["#ff7a50", "you"],
      ["rgba(160,200,255,0.85)", "crowd (one domain; the rest are copies)"],
    ]);
  }

  dispose(): void {
    this.people?.dispose();
    this.scenery?.dispose();
    this.meadow?.dispose();
    this.materials?.dispose();
    this.renderer?.dispose();
  }
}
