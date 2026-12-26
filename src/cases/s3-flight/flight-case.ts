import { STATIC_BOOST_KNOBS, boostOf } from "../observer-boost";
import { travelReadout } from "../speed-readout";
import { flySpeedKnob, flyTarget } from "../../shell/motion";
import { SPHERICAL, parseFrame } from "../../math/space";
import { type About, type ControlSet, FLY } from "../../shell/controls";
import { type Mat4, transformVec } from "../../math/mat4";
import * as S3 from "../../math/s3";
import type {
  Case,
  DiagramContext,
  KnobDef,
  KnobValues,
  RenderTarget,
  CaseContext,
  SpeedReadout,
} from "../../shell/case";
import { drawFlightDiagram } from "./diagram";
import { substeps } from "../../shell/substeps";
import { decodeNumbers, encodeNumbers } from "../../shell/url-state";
import type { InputFrame } from "../../shell/input";
import { sphere, ship } from "../../render/curved/mesh-data";
import {
  CurvedRenderer,
  type DrawItem,
  FLOATS_PER_INSTANCE,
  type GpuMesh,
  type InstanceSet,
} from "../../render/curved/renderer";
import { exportForGrRaytracer } from "./export";
import { applyLook, flyStep } from "./flight-step";
import {
  MATERIAL_EMISSIVE,
  MATERIAL_LIT,
  SCENES,
  type Scene,
  type SceneId,
  buildScene,
  hsv,
} from "./scenes";

/** Longest simulation step, in seconds. A frame is covered exactly, in steps no longer than this. */
const SIM_STEP = 1 / 120;

const TRAIL_CAPACITY = 4000;

function hexToRgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
}

/** Knobs that change geometry; when one changes, the scene's meshes are rebuilt. */
const GEOMETRY_KEYS = [
  "scene",
  "R",
  "thickness",
  "knotP",
  "knotQ",
  "hopfRings",
  "hopfFibres",
  "dust",
];

/**
 * M2: free flight through S³. The ship's frame is an SO(4) matrix; thrust slides it along the
 * geodesic it faces, mouse and keys rotate it. Rendering uses the shared projective
 * rasterizer with its direct and antipodal passes.
 */
export class S3FlightCase implements Case {
  readonly knobs: readonly KnobDef[] = [
    {
      kind: "select",
      key: "scene",
      hint: "What fills the sphere: regular polytopes, Hopf circles, a knotted torus, rocks, or a lamp at your antipode.",
      primary: true,
      label: "Scene",
      options: SCENES,
      default: "600-cell",
      // Small polytopes need a small sphere to fill the view; big ones a bigger one.
      presets: {
        "8-cell": { R: 4, thickness: 0.06, fog: 0.03 },
        "16-cell": { R: 4, thickness: 0.06, fog: 0.03 },
        "24-cell": { R: 5, thickness: 0.08, fog: 0.025 },
        "120-cell": { R: 12, thickness: 0.1, fog: 0.02 },
        "600-cell": { R: 10, thickness: 0.12, fog: 0.02 },
        hopf: { R: 8, thickness: 0.06, fog: 0.015 },
        clifford: { R: 6, thickness: 0.12, fog: 0.01 },
        dust: { R: 12, fog: 0.02 },
        lamp: { R: 12, fog: 0 },
      },
    },
    {
      kind: "number",
      key: "R",
      hint: "Radius of the 3-sphere. A straight line all the way round is 2πR long.",
      label: "Radius R (m)",
      min: 2,
      max: 60,
      step: 0.5,
      default: 10,
    },
    {
      kind: "number",
      key: "thickness",
      visible: (v) => v.scene !== "dust" && v.scene !== "lamp",
      label: "Rod thickness (m)",
      min: 0.02,
      max: 1,
      step: 0.01,
      default: 0.12,
    },
    flySpeedKnob("Speed (m/s)", { min: 0.5, max: 30, step: 0.5, default: 3 }),
    {
      kind: "boolean",
      key: "antipodal",
      hint: "Also draw the second image of everything, seen the long way round the sphere.",
      label: "Antipodal pass",
      default: true,
    },
    {
      kind: "select",
      key: "view",
      basic: true,
      hint: "Cockpit sees from the ship; Chase follows behind it, so you can see the ship.",
      label: "View",
      options: { Cockpit: "cockpit", Chase: "chase" },
      default: "cockpit",
    },
    {
      kind: "boolean",
      key: "trail",
      basic: true,
      hint: "Leave markers behind you. Fly far enough and you see them ahead of you.",
      label: "Echo trail",
      default: false,
    },
    {
      kind: "number",
      key: "fog",
      hint: "How quickly distant things fade into the background.",
      visible: (v) => v.scene !== "lamp",
      folder: "Look",
      label: "Fog (per m)",
      min: 0,
      max: 0.2,
      step: 0.002,
      default: 0.02,
    },
    { kind: "color", key: "fogColor", folder: "Look", label: "Fog colour", default: "#05070d" },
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
    {
      kind: "number",
      key: "knotP",
      hint: "The knot winds p times one way and q times the other way round the Clifford torus.",
      visible: (v) => v.scene === "clifford",
      folder: "Scene details",
      label: "Knot p (Clifford torus)",
      min: 1,
      max: 9,
      step: 1,
      default: 2,
    },
    {
      kind: "number",
      key: "knotQ",
      hint: "The knot winds p times one way and q times the other way round the Clifford torus.",
      visible: (v) => v.scene === "clifford",
      folder: "Scene details",
      label: "Knot q (Clifford torus)",
      min: 1,
      max: 9,
      step: 1,
      default: 3,
    },
    {
      kind: "number",
      key: "hopfRings",
      hint: "Circles of the Hopf fibration. Any two of them are linked once.",
      visible: (v) => v.scene === "hopf",
      folder: "Scene details",
      label: "Hopf rings",
      min: 1,
      max: 9,
      step: 1,
      default: 5,
    },
    {
      kind: "number",
      key: "hopfFibres",
      hint: "How many circles are drawn on each ring.",
      visible: (v) => v.scene === "hopf",
      folder: "Scene details",
      label: "Fibres per ring",
      min: 4,
      max: 48,
      step: 1,
      default: 18,
    },
    {
      kind: "number",
      key: "dust",
      visible: (v) => v.scene === "dust" || v.scene === "lamp",
      folder: "Scene details",
      label: "Rocks (dust field)",
      min: 50,
      max: 5000,
      step: 50,
      default: 800,
    },
    { kind: "button", key: "export", label: "Export view for gr_raytracer", dev: true },
    ...STATIC_BOOST_KNOBS,
  ];
  readonly about: About = {
    title: "S³ flight: inside the 3-sphere",
    summary:
      "You are inside S³, the three-dimensional surface of a four-dimensional ball. It is finite but has no edge: every straight line is a great circle of length 2πR. Light goes all the way round too, so you see every object twice, once directly and once from behind, through your antipode.",
    tryThis: [
      "Fly straight ahead for 2πR and you come back to where you started.",
      "Turn on Echo trail and look for your own trail ahead of you.",
      "Try the Antipodal lamp scene: its light refocuses on the far side of the sphere.",
      "Under Observer boost, set β to 0.9 c: straight rods bend into arcs and you see partly behind you.",
      "Switch off the antipodal pass to see what the second image adds.",
    ],
  };

  controls(): ControlSet {
    return FLY;
  }

  private renderer?: CurvedRenderer;
  private items: { mesh: GpuMesh; instances: InstanceSet }[] = [];
  private scene?: Scene;
  private geometryKey = "";
  private ship!: S3.S3Isometry;
  private velocity = [0, 0, 0];
  /** Metres flown since the start, and whether we have been near the antipode since. */
  private flown = 0;
  private wentFar = false;
  private readonly news: string[] = [];
  private time = 0;
  private knobs_: KnobValues = {};
  private shipMesh?: GpuMesh;
  private shipInstances?: InstanceSet;
  private crumbMesh?: GpuMesh;
  private crumbs?: InstanceSet;
  private crumbData = new Float32Array(TRAIL_CAPACITY * FLOATS_PER_INSTANCE);
  private crumbCount = 0;
  private crumbNext = 0;
  private lastCrumb?: S3.S3Point;
  private meshScaleKey = "";
  private pendingExport = false;

  init(ctx: CaseContext): void {
    const gpu = ctx.gpu;
    this.renderer = new CurvedRenderer(gpu, { curvature: 1 });
    this.shipInstances = this.renderer.createInstances(1);
    this.crumbs = this.renderer.createInstances(TRAIL_CAPACITY);
  }

  private rebuild(k: KnobValues): void {
    const r = this.renderer!;
    for (const item of this.items) {
      r.destroyMesh(item.mesh);
      item.instances.destroy();
    }
    const R = k.R as number;
    this.scene = buildScene(k.scene as SceneId, {
      rodRadius: (k.thickness as number) / 2 / R,
      knotP: k.knotP as number,
      knotQ: k.knotQ as number,
      hopfRings: k.hopfRings as number,
      hopfFibres: k.hopfFibres as number,
      dustCount: k.dust as number,
      dustSize: 0.25 / R,
    });
    this.items = this.scene.objects.map((o) => {
      const instances = r.createInstances(o.instances.length / FLOATS_PER_INSTANCE);
      instances.write(o.instances);
      return { mesh: r.createMesh(o.mesh), instances };
    });
    const sceneChanged = !this.geometryKey.startsWith(`${k.scene}|`);
    if (sceneChanged || !this.ship) this.resetShip();
    // Meshes whose size is in metres depend on R.
    const scaleKey = String(R);
    if (scaleKey !== this.meshScaleKey) {
      this.meshScaleKey = scaleKey;
      if (this.shipMesh) r.destroyMesh(this.shipMesh);
      if (this.crumbMesh) r.destroyMesh(this.crumbMesh);
      this.shipMesh = r.createMesh(ship(0.8 / R));
      this.crumbMesh = r.createMesh(sphere(0.05 / R, 5, 8));
    }
  }

  /** Back to start (R). */
  reset(): void {
    this.resetShip();
  }

  private resetShip(): void {
    this.ship = this.scene!.start;
    this.velocity = [0, 0, 0];
    this.flown = 0;
    this.wentFar = false;
    this.crumbCount = 0;
    this.crumbNext = 0;
    this.lastCrumb = undefined;
  }

  benchmark(): void {
    this.resetShip();
    // A fixed, slightly turned view so the benchmark sees both near and far images.
    this.ship = S3.compose(
      this.ship,
      S3.compose(S3.axisRotation(2, 0, -0.35), S3.axisRotation(2, 1, -0.2)),
    );
  }

  onButton(key: string): void {
    if (key === "export") this.pendingExport = true;
  }

  update(dt: number, input: InputFrame, k: KnobValues): void {
    this.knobs_ = k;
    const key = GEOMETRY_KEYS.map((g) => String(k[g])).join("|");
    if (key !== this.geometryKey) {
      this.rebuild(k);
      this.geometryKey = key;
    }
    this.time += dt;
    const R = k.R as number;

    // Rotation straight from this frame's input (mouse deltas are per frame, not per step).
    let f = applyLook(this.ship, input.look);
    const target = flyTarget(input, k.speed as number);
    substeps(dt, SIM_STEP, (h) => {
      f = flyStep(f, this.velocity, target, R, h);
      this.flown += Math.hypot(...this.velocity) * h;
    });
    this.ship = S3.reorthonormalize(f);
    this.watchJourney();
    if (k.trail) this.dropCrumbs(R);
  }

  /** Geodesic distance from the start, as a fraction of πR (1 = the antipode). */
  private fromStart(): number {
    const d = S3.distance(S3.framePosition(this.ship), S3.framePosition(this.scene!.start));
    return d / Math.PI;
  }

  private watchJourney(): void {
    const x = this.fromStart();
    if (!this.wentFar && x > 0.97) {
      this.wentFar = true;
      this.news.push("You are at your antipode: as far from the start as S³ allows.");
      this.reached.push("antipode");
    } else if (this.wentFar && x < 0.03) {
      this.wentFar = false;
      this.news.push("Back where you started, without ever turning round.");
      this.reached.push("home");
    }
  }

  /** The lap round S³ (2πR), as the ring by the status line. */
  progress(): number {
    if (!this.scene || !this.ship) return 0;
    const R = this.knobs_.R as number;
    return (this.flown / (2 * Math.PI * R)) % 1;
  }

  status(): string {
    if (!this.scene || !this.ship) return "";
    const R = this.knobs_.R as number;
    const d = this.fromStart() * Math.PI * R;
    return `${d.toFixed(1)} m from the start`;
  }

  speed(): SpeedReadout {
    return travelReadout(Math.hypot(...this.velocity), this.knobs_);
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
    return encodeNumbers(this.ship);
  }

  setPose(pose: string): boolean {
    const xs = decodeNumbers(pose, 16);
    if (!xs) return false;
    const ship = parseFrame(SPHERICAL, xs);
    if (!ship) return false;
    this.ship = ship as S3.S3Isometry;
    this.velocity = [0, 0, 0];
    return true;
  }

  private dropCrumbs(R: number): void {
    const pos = S3.framePosition(this.ship);
    if (this.lastCrumb && S3.distance(pos, this.lastCrumb) < 0.35 / R) return;
    this.lastCrumb = pos;
    // Drop crumbs a little below the flight line, not on it: every point of S³ lies opposite
    // some crumb we left, and a crumb seen from exactly its antipode fills the whole sky.
    const m: Mat4 = S3.compose(this.ship, S3.translation(S3.tangentAtOrigin(0, -0.4 / R, 0)));
    const off = this.crumbNext * FLOATS_PER_INSTANCE;
    this.crumbData.set(m, off);
    this.crumbData.set([...hsv((this.crumbNext / 300) % 1, 0.7, 1), MATERIAL_EMISSIVE], off + 16);
    this.crumbNext = (this.crumbNext + 1) % TRAIL_CAPACITY;
    this.crumbCount = Math.min(this.crumbCount + 1, TRAIL_CAPACITY);
    this.crumbs!.write(this.crumbData, this.crumbCount);
  }

  /** The camera frame: the ship itself, or behind and above it in chase view. */
  private cameraFrame(): S3.S3Isometry {
    if (this.knobs_.view !== "chase") return this.ship;
    const R = this.knobs_.R as number;
    return S3.compose(this.ship, S3.translation(S3.tangentAtOrigin(0, 0.7 / R, 3 / R)));
  }

  private aspect = 16 / 9;

  diagram(d: DiagramContext): void {
    if (!this.scene) return;
    const fovY = ((this.knobs_.fov as number) * Math.PI) / 180;
    drawFlightDiagram(d, this.scene, S3.inverse(this.cameraFrame()), fovY, this.aspect, this.time);
  }

  render(encoder: GPUCommandEncoder, target: RenderTarget): void {
    this.aspect = target.width / target.height;
    const r = this.renderer;
    if (!r || !this.scene) return;
    const k = this.knobs_;
    const camera = this.cameraFrame();
    const view = S3.inverse(camera);
    const draw: DrawItem[] = [...this.items];
    if (k.view === "chase" && this.shipMesh && this.shipInstances) {
      const data = new Float32Array(FLOATS_PER_INSTANCE);
      data.set(this.ship);
      data.set([0.9, 0.92, 1, MATERIAL_LIT], 16);
      this.shipInstances.write(data);
      draw.push({ mesh: this.shipMesh, instances: this.shipInstances });
    }
    if (k.trail && this.crumbMesh && this.crumbs && this.crumbCount > 0) {
      draw.push({ mesh: this.crumbMesh, instances: this.crumbs });
    }
    const lampWorld = this.scene.lamp;
    r.render(
      encoder,
      target,
      {
        view,
        fovY: ((k.fov as number) * Math.PI) / 180,
        radius: k.R as number,
        time: this.time,
        fogColor: hexToRgb(k.fogColor as string),
        fogDensity: k.fog as number,
        lamp: lampWorld
          ? { position: transformVec(view, lampWorld), color: [0.5, 0.42, 0.3] }
          : undefined,
        headlight: lampWorld ? 0.08 : 0.85,
        ambient: lampWorld ? 0.02 : 0.12,
        antipodal: k.antipodal as boolean,
        boost: boostOf(k),
      },
      draw,
    );
    if (this.pendingExport) {
      this.pendingExport = false;
      exportForGrRaytracer(this.scene, view, {
        fovY: ((k.fov as number) * Math.PI) / 180,
        width: target.width,
        height: target.height,
        radius: k.R as number,
      });
    }
  }

  dispose(): void {
    this.renderer?.dispose();
    for (const item of this.items) item.instances.destroy();
    this.shipInstances?.destroy();
    this.crumbs?.destroy();
  }
}
