import { CityDrawer, type CityThings } from "../../city/drawer";
import { CITY_BANDS, CITY_LAYERS } from "../../city/layers";
import { VEHICLES } from "../../city/vehicle";
import { type Block, PAINTS, type Placed, planBlock } from "../../city/plan";
import { scaled } from "../../city/draft";
import { SIGNAL } from "../../city/furniture";
import { type Box, boxRound, solidsOf, unhidden } from "../../city/horizon";
import { KERB_HEIGHT, PITCH } from "../../city/street";
import { type Car, type LightState, carsInSight, lightState, walkersOf } from "../../city/traffic";
import { EYE, keepOut } from "../../city/walk";
import { type Mat4, identity } from "../../math/mat4";
import { type LightBoost, dopplerOf } from "../../math/boost";
import { FLAT } from "../../math/space";
import { sightTest } from "../closed/cover";
import { type People, PeopleLoader, type WalkingPerson } from "../../people/people";
import { SkyDrawer } from "../../relativity/sky";
import { addVelocity, gammaOf } from "../../relativity/observer";
import { luminance, shiftOf } from "../../relativity/spectrum";
import type { V3 } from "../../relativity/worldline";
import { FLOATS_PER_VERTEX, type MeshData, sphere } from "../../render/curved/mesh-data";
import {
  CurvedRenderer,
  type Effects,
  FLOATS_PER_INSTANCE,
  type GpuMesh,
  type InstanceSet,
} from "../../render/curved/renderer";
import type { DuePart, ShadowView } from "../../render/curved/sun-shadows";
import type { Thing } from "../../render/curved/textured";
import type { Bounds } from "../../render/curved/textured-mesh";
import { MaterialsLoader } from "../../scenery/materials";
import { type Planted, type Scenery, SceneryLoader } from "../../scenery/scenery";
import type {
  Case,
  CaseContext,
  DiagramContext,
  KnobDef,
  KnobValues,
  RenderTarget,
  SpeedReadout,
} from "../../shell/case";
import { type About, type ControlSet, FLY_LINES } from "../../shell/controls";
import { EZ_TREE, ROCKETBOX } from "../../shell/credits";
import { substeps } from "../../shell/fixed-step";
import type { InputFrame } from "../../shell/input";
import { easeVelocity } from "../../shell/motion";
import { decodeNumbers, encodeNumbers } from "../../shell/url-state";
import { effectKnob } from "../effects";
import { boostKnobs } from "../observer-boost";
import { cityReadout } from "../speed-readout";
import { drawCityMap } from "./diagram";

/** Eight kinds of tree (see src/scenery/scenery.ts). */
const TREE_KINDS = 8;
/** Average pace of the people (m/s). */
const PACE = 1.35;
/** Small things vanish at this apparent distance (m), after shrinking from 85 % of it on. */
const SMALL = 130;
/** Sunlight comes from here: city axes (east, up, south). */
const SUN: V3 = unit([0.24, 0.78, 0.57]);
/** Wavelength (nm) and strength of the signals' lamps: light of a single colour. */
const LAMPS: Record<LightState, readonly [number, number]> = {
  red: [632, 0.9],
  amber: [592, 0.5],
  green: [512, 0.8],
};
const LAMP_ORDER: readonly LightState[] = ["red", "amber", "green"];
/** Before a crossing with a red light, looking north. */
const START = { at: [PITCH / 2, EYE, 53], yaw: 0, pitch: 0.06 } as const;

/** The curved renderer's material for a lamp of one wavelength (see curved.wgsl). */
const SPECTRAL_LINE = 3;
/** The sky at the horizon. */
const HAZE = [0.78, 0.84, 0.9] as const;
/** No tree is higher (m), and nothing stands higher on a roof. */
const TREE_TOP = 20;
const ON_THE_ROOF = 6;
const PERSON: Bounds = { radius: 0.9, top: 2.1 };
const NONE: readonly Box[] = [];
const WHEELS = Object.values(VEHICLES).map((v) => v.wheel);

/** A block with what it takes up and what it hides. */
interface Cell {
  readonly i: number;
  readonly j: number;
  readonly block: Block;
  readonly box: Box;
  readonly solids: readonly Box[];
}

/** Something in the picture, and how to have it drawn if nothing hides it. */
interface Found {
  readonly box: Box;
  readonly solids: readonly Box[];
  readonly draw?: () => void;
}

const STANDING = { distance: 0, walk: 0, time: 0 } as const;

/** A ball in flat space, made from one on the 3-sphere so small that it is flat. */
function flatBall(radius: number): MeshData {
  const { vertices, indices } = sphere(1e-3, 8, 12);
  const flat = vertices.slice();
  for (let i = 0; i < flat.length; i += FLOATS_PER_VERTEX) {
    for (let c = 0; c < 3; c++) flat[i + c] *= radius / 1e-3;
    flat[i + 3] = 1;
    flat[i + 7] = 0;
  }
  return { vertices: flat, indices };
}

/**
 * Brightness of a white wall in light shifted by D, at rest 1, with what it gives off by its own
 * warmth; steps of 2 % in D are enough.
 */
const whites = new Map<number, readonly [sun: number, heat: number]>();
function whiteAt(D: number, heat: boolean): number {
  const step = Math.round(50 * Math.log(D));
  let w = whites.get(step);
  if (!w) {
    const { columns, logWhite } = shiftOf(Math.exp(step / 50));
    const sun = Math.exp(logWhite);
    whites.set(step, (w = [sun, sun * Math.max(0, luminance(columns[6]))]));
  }
  return w[0] + (heat ? w[1] : 0);
}

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function unit(v: V3): V3 {
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
}

const DRIVING: ControlSet = {
  mode: "walk",
  lines: [
    { actions: ["forward", "left", "back", "right"], label: "move along the street" },
    { pointer: true, label: "look" },
    { actions: ["boost"], label: "faster" },
    { actions: ["toggleFly"], label: "take off" },
  ],
};
const FLYING: ControlSet = {
  mode: "fly",
  lines: [
    ...FLY_LINES.filter((l) => !l.actions?.includes("rollLeft")),
    { actions: ["toggleFly"], label: "land" },
  ],
};

/** The frame of something that stands at `at`, seen from `eye` along the axes that `to` turns to. */
function placed(at: V3, turn: number, eye: V3, to: (v: V3) => V3 = (v) => v): Mat4 {
  const a = (Math.PI / 2) * turn;
  const [co, si] = [Math.cos(a), Math.sin(a)];
  const m = identity();
  m.set(to([co, 0, -si]), 0);
  m.set(to([0, 1, 0]), 4);
  m.set(to([si, 0, co]), 8);
  m.set(to([at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]]), 12);
  return m;
}

/** The traffic signal on corner q of block (i, j). */
function signalAt(i: number, j: number, q: number): Placed {
  const [co, si] = [Math.cos((q * Math.PI) / 2), Math.sin((q * Math.PI) / 2)];
  const [x, z] = [7, 9.8];
  const [ox, oz] = [co * x + si * z, -si * x + co * z];
  const at = [(i - 0.5 * Math.sign(ox)) * PITCH + ox, (j - 0.5 * Math.sign(oz)) * PITCH + oz];
  return { at: [at[0], at[1]], turn: q, tint: [1, 1, 1] };
}

/** How far away what moves still casts a shadow (m). */
const MOVING_SHADOWS = 100;
/** How far things may stand from the edge of a map and still throw a shadow onto it (m). */
const SHADOW_MARGIN = 45;

/**
 * A city in flat spacetime, seen by a fast observer. The picture is what a camera would take:
 * every point is seen where it was when its light set out, in the direction in which that light
 * arrives at a moving camera (aberration), with its colour and brightness shifted.
 */
export class CityCase implements Case {
  readonly knobs: readonly KnobDef[] = [
    ...boostKnobs(
      { "Where you look": "view", "North, along the street": "north" },
      "It adds to your own motion by the relativistic sum, so together they stay below light speed.",
    ).map((d): KnobDef =>
      d.kind === "number"
        ? { ...d, folder: undefined, primary: true }
        : { ...d, folder: undefined, basic: true },
    ),
    {
      kind: "number",
      key: "c",
      basic: true,
      hint: "Light is slowed down in this city, so that cars and you come near its speed. It sets how old the light is that you see things by, and how fast you and the traffic are.",
      label: "Speed of light c (m/s)",
      min: 10,
      max: 300,
      step: 1,
      default: 40,
      marks: [
        { label: "20", value: 20 },
        { label: "40", value: 40 },
        { label: "300", value: 300 },
      ],
    },
    {
      kind: "number",
      key: "speed",
      basic: true,
      hint: "How fast you go when you press W, as a share of c. Shift doubles your rapidity, which brings you closer to c but never to it.",
      label: "Walk / fly speed (c)",
      min: 0.05,
      max: 0.95,
      step: 0.01,
      default: 0.35,
    },
    {
      kind: "number",
      key: "traffic",
      basic: true,
      hint: "Speed of the cars. Fast ones are shorter (length contraction), look turned (Terrell rotation) and are blue coming, red going.",
      label: "Speed of the cars (c)",
      min: 0,
      max: 0.95,
      step: 0.01,
      default: 0.25,
    },
    effectKnob(
      "doppler",
      "Colour shift",
      "Colours shift: infrared becomes visible ahead of you, ultraviolet behind you. Off shows only where things appear.",
    ),
    effectKnob(
      "beaming",
      "Brightness change",
      "Light from ahead gets much brighter and light from behind fainter (the searchlight effect). Off keeps the brightness and shifts only the colours.",
      (v) => v.doppler === true,
    ),
    effectKnob(
      "aberration",
      "Aberration",
      "When you move, light from everywhere comes in from further ahead, as rain does. Off shows things in the directions in which someone at rest sees them, still in the colours of your speed.",
    ),
    effectKnob(
      "delay",
      "Light delay",
      "You see everything where it was when its light set out, so fast cars look turned, and longer coming than going. Off shows every car and person where they are now, which nobody could see.",
    ),
    effectKnob(
      "contraction",
      "Length contraction",
      "Cars and people are shorter along their way, by 40 % at 0.8 c. Off gives them the length they have at rest. Turn off the light delay too to see this alone.",
    ),
    effectKnob(
      "heat",
      "Heat glow",
      "At 22 °C everything glows in the far infrared. From about 0.96 c on, that is visible light ahead of you.",
      (v) => v.doppler === true,
    ),
    effectKnob(
      "shadows",
      "Shadows",
      "Buildings, trees, people and cars take the sun from what is behind them. Off is easier on slower GPUs.",
    ),
    {
      kind: "number",
      key: "crowd",
      hint: "People on the pavement round each block.",
      label: "People per block",
      min: 0,
      max: 12,
      step: 1,
      default: 5,
    },
    {
      kind: "number",
      key: "density",
      label: "Traffic density",
      min: 0,
      max: 1,
      step: 0.05,
      default: 0.6,
    },
    {
      kind: "number",
      key: "reach",
      folder: "Look",
      hint: "How far the city is drawn. It fades into the haze before it ends.",
      label: "View distance (m)",
      min: 120,
      max: 600,
      step: 10,
      default: 320,
    },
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
      kind: "boolean",
      key: "adapt",
      folder: "Look",
      hint: "Your eyes get used to the average brightness of the picture. Off shows the full glare ahead.",
      label: "Eyes adapt",
      default: true,
    },
    {
      kind: "number",
      key: "exposure",
      folder: "Look",
      hint: "Brightness in stops: each one doubles the light.",
      label: "Exposure (stops)",
      min: -8,
      max: 12,
      step: 0.5,
      default: 0,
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
    title: "Relativistic city",
    summary:
      "An ordinary city in which light is slow enough to race. Turn up β to see the street as someone flashing past you would: everything crowds towards where they are heading, colours shift and the light ahead becomes a glare. Every point is drawn where it was when its light set out, so fast cars look turned, not just shorter.",
    tryThis: [
      "Drag β slowly from 0 to 0.9: the houses beside you, then those behind you, move into the picture.",
      "Look at a red traffic light and raise β to about 0.2: it turns green.",
      "At β = 0.3 the trees ahead glow: you see them by their infrared, which leaves reflect strongly.",
      "At β = 0.9 look ahead: the coloured rings are gaps in sunlight's infrared, where water vapour in the air has swallowed it, shifted into view.",
      "At β = 0.97 you see the city's own heat: at 22 °C everything glows in far infrared, and ahead that is now visible light.",
      "Set β to 0 and the cars to 0.8 c, and watch one pass: you see its back while it is still beside you, and its two ends in different colours.",
      "Set light to 10 m/s and look at the people: the foot that swings forward moves at up to 0.7 c, so those who come towards you have bluer legs than heads, and those who leave have darker ones.",
      "Watch the shadow of a fast car: for the car the sun stands further ahead, and its shadow is that of a shorter car in older light.",
      "Press W and look at the end of the street: when you speed up, it first seems to move away.",
      "Under Effects, switch the parts of relativity off one by one. With fast cars and no light delay you see their contraction alone; at β = 0.9 without aberration, the street keeps its shape and only its colours change.",
      "Turn off the brightness change to see the colours behind you, which would be too faint.",
    ],
    credits: [ROCKETBOX, EZ_TREE],
  };

  controls(): ControlSet {
    return this.flying ? FLYING : DRIVING;
  }

  private k: KnobValues = {};
  private renderer?: CurvedRenderer;
  private materials?: MaterialsLoader;
  private pictures?: MaterialsLoader;
  private scenery?: SceneryLoader;
  private city?: CityDrawer;
  private people?: PeopleLoader;
  private sky?: SkyDrawer;
  private bulb?: GpuMesh;
  private bulbs?: InstanceSet;

  private eye: V3 = START.at;
  private yaw: number = START.yaw;
  private pitch: number = START.pitch;
  private flying = false;
  /** Rapidity along right, up and forward, eased: speed is its tanh. */
  private rapidity = [0, 0, 0];
  /** Metres the cars have driven and an average person has walked. */
  private driven = 9;
  private walked = 0;
  private readonly cells = new Map<string, Cell>();
  private cars: readonly Car[] = [];
  private readonly reached: string[] = [];
  private aspect = 1.6;

  init({ gpu }: CaseContext): void {
    const renderer = new CurvedRenderer(gpu, { spectral: true, curvature: 0, sun: SUN });
    this.renderer = renderer;
    this.materials = new MaterialsLoader(gpu);
    this.pictures = new MaterialsLoader(gpu, {
      path: "city/materials.webp",
      layers: CITY_LAYERS.length,
      bands: CITY_BANDS,
    });
    this.scenery = new SceneryLoader(gpu, renderer, this.materials);
    this.city = new CityDrawer(gpu, renderer, this.pictures);
    this.people = new PeopleLoader(gpu, renderer);
    this.sky = new SkyDrawer(gpu, renderer);
    this.bulb = renderer.createMesh(flatBall(SIGNAL.radius));
    this.bulbs = renderer.createInstances(64);
  }

  reset(): void {
    this.eye = START.at;
    this.yaw = START.yaw;
    this.pitch = START.pitch;
    this.flying = false;
    this.rapidity = [0, 0, 0];
  }

  benchmark(): void {
    this.reset();
    this.driven = 9;
    this.walked = 0;
  }

  readonly poseVersion = 1;

  getPose(): string {
    return encodeNumbers([
      ...this.eye,
      this.yaw,
      this.pitch,
      this.flying ? 1 : 0,
      this.driven % PITCH,
    ]);
  }

  setPose(pose: string): boolean {
    const xs = decodeNumbers(pose, 7);
    if (!xs) return false;
    this.eye = keepOut([xs[0], xs[1], xs[2]]);
    this.yaw = xs[3];
    this.pitch = Math.max(-1.5, Math.min(1.5, xs[4]));
    this.flying = xs[5] === 1;
    this.driven = xs[6];
    this.rapidity = [0, 0, 0];
    return true;
  }

  /** Camera axes in the city: right, up and back. */
  private axes(): [V3, V3, V3] {
    const [cy, sy] = [Math.cos(this.yaw), Math.sin(this.yaw)];
    const [cp, sp] = [Math.cos(this.pitch), Math.sin(this.pitch)];
    return [
      [cy, 0, sy],
      [-sy * sp, cp, cy * sp],
      [-sy * cp, -sp, cy * cp],
    ];
  }

  /** Your own velocity through the city (units of c), along the city's axes. */
  private ownVelocity(): V3 {
    const eta = Math.hypot(...this.rapidity);
    if (eta < 1e-6) return [0, 0, 0];
    const [r, u, f] = this.rapidity.map((x) => (x * Math.tanh(eta)) / eta);
    const [cy, sy] = [Math.cos(this.yaw), Math.sin(this.yaw)];
    if (!this.flying) return [r * cy + f * sy, 0, r * sy - f * cy];
    const [right, up, back] = this.axes();
    return [0, 1, 2].map((i) => r * right[i] + u * up[i] - f * back[i]) as unknown as V3;
  }

  /** The observer's velocity: your own and the boost together, along the camera's axes. */
  private observer(): V3 {
    const axes = this.axes();
    const inCamera = (v: V3): V3 =>
      axes.map((a) => a[0] * v[0] + a[1] * v[1] + a[2] * v[2]) as unknown as V3;
    const beta = (this.k.beta as number) ?? 0;
    const direction: V3 = this.k.boostDir === "north" ? inCamera([0, 0, -1]) : [0, 0, -1];
    return addVelocity(inCamera(this.ownVelocity()), direction, beta);
  }

  update(dt: number, input: InputFrame, k: KnobValues): void {
    this.k = k;
    if (input.actions.has("toggleFly")) {
      this.flying = !this.flying;
      if (this.flying) this.reached.push("flew");
    }
    this.yaw += input.look[0];
    this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch + input.look[1]));
    const c = k.c as number;
    // Shift doubles the rapidity, the measure of speed that adds up.
    const top = Math.atanh(k.speed as number) * (input.boost ? 2 : 1);
    const [r, u, f] = input.move;
    const target = [r, this.flying ? u : 0, f].map((x) => x * top);
    substeps(dt, 1 / 60, (h) => {
      easeVelocity(this.rapidity, target, h);
      const v = this.ownVelocity();
      // `h` passes on your own clock; the city's clock runs faster by γ.
      const passed = h * gammaOf(v);
      const to = this.eye.map((x, i) => x + v[i] * c * passed) as unknown as V3;
      this.eye = keepOut(this.flying ? to : [to[0], this.landing(to[1], h), to[2]]);
      this.driven += (k.traffic as number) * c * passed;
      this.walked += PACE * passed;
    });
    if (Math.hypot(...this.observer()) >= 0.9) this.reached.push("fast");
  }

  /** Sinks back to eye height after a flight. */
  private landing(y: number, h: number): number {
    return EYE + (y - EYE) * Math.exp(-3 * h);
  }

  status(): string {
    if (this.flying) return `Flying, ${this.eye[1].toFixed(0)} m up`;
    return Math.hypot(...this.ownVelocity()) < 0.005 ? "Standing still" : "Walking";
  }

  speed(): SpeedReadout {
    const { beta, c, doppler } = this.k;
    return cityReadout(
      this.ownVelocity(),
      this.observer(),
      beta as number,
      c as number,
      doppler as boolean,
    );
  }

  achieved(): string[] {
    return this.reached.splice(0);
  }

  private cell(i: number, j: number): Cell {
    const key = `${i},${j}`;
    let cell = this.cells.get(key);
    if (!cell) {
      if (this.cells.size > 2000) this.cells.clear();
      const block = planBlock(i, j, TREE_KINDS);
      const solids = solidsOf(block);
      const top = Math.max(TREE_TOP, ...solids.map((b) => b.top + ON_THE_ROOF));
      const box = boxRound(...block.centre, PITCH / 2, top);
      this.cells.set(key, (cell = { i, j, block, box, solids }));
    }
    return cell;
  }

  render(encoder: GPUCommandEncoder, target: RenderTarget): void {
    const r = this.renderer;
    if (!r || !this.city) return;
    const k = this.k;
    this.aspect = target.width / target.height;
    const axes = this.axes();
    const eye = this.eye;
    const velocity = this.observer();
    const gamma = gammaOf(velocity);
    const boost: LightBoost = { u: scaled(velocity, gamma), gamma };
    const effects: Effects = {
      aberration: k.aberration as boolean,
      delay: k.delay as boolean,
      contraction: k.contraction as boolean,
      heat: k.heat as boolean,
    };
    /** What aberration does to the picture. */
    const bent: LightBoost = effects.aberration ? boost : { u: [0, 0, 0], gamma: 1 };
    const fovY = ((k.fov as number) * Math.PI) / 180;
    const reach = k.reach as number;
    const c = k.c as number;
    const inCamera = (v: V3): V3 =>
      axes.map((a) => a[0] * v[0] + a[1] * v[1] + a[2] * v[2]) as unknown as V3;
    /** Where something stands, in camera coordinates. */
    const frameAt = (at: V3, turn: number): Mat4 => placed(at, turn, eye, inCamera);

    const sight = { fovY, aspect: this.aspect, distance: reach, boost: bent };
    /** Whether something with these bounds, standing at height y, is in the picture. */
    const inPicture = ({ radius, top }: Bounds): ((at: V3) => boolean) => {
      const test = sightTest(FLAT, sight, Math.hypot(radius, top / 2));
      return ([x, y, z]) => test(...inCamera([x - eye[0], y + top / 2 - eye[1], z - eye[2]]));
    };

    // Everything that is in the picture; what buildings hide is taken out before it is drawn.
    const found: Found[] = [];
    const find = (at: V3, { radius, top }: Bounds, draw: () => void): void => {
      found.push({ box: boxRound(at[0], at[2], radius, at[1] + top), draw, solids: NONE });
    };
    const things: CityThings = new Map();
    const put = (kind: string, thing: Thing): void => {
      const list = things.get(kind);
      if (list) list.push(thing);
      else things.set(kind, [thing]);
    };
    const tests = new Map<string, { bounds: Bounds; seen: (at: V3) => boolean } | undefined>();
    const kindOf = (kind: string) => {
      if (!tests.has(kind)) {
        const bounds = this.city!.bounds(kind);
        tests.set(kind, bounds && { bounds, seen: inPicture(bounds) });
      }
      return tests.get(kind);
    };
    const still = (kind: string, p: Placed, y = KERB_HEIGHT, nearer = 0): void => {
      const known = kindOf(kind);
      const at: V3 = [p.at[0], y, p.at[1]];
      if (!known?.seen(at)) return;
      find(at, known.bounds, () =>
        put(kind, { frame: frameAt(at, p.turn), tint: p.tint, scale: p.scale ?? 1, nearer }),
      );
    };
    /** As `still`, for small things, which shrink away far off. */
    const small = (kind: string, p: Placed, y = KERB_HEIGHT, also?: () => void): void => {
      const known = kindOf(kind);
      const at: V3 = [p.at[0], y, p.at[1]];
      if (!known?.seen(at)) return;
      const x = inCamera([at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]]);
      const apparent = Math.hypot(...x) * dopplerOf(bent, x);
      const scale = Math.min(1, (SMALL - apparent) / (0.15 * SMALL)) * (p.scale ?? 1);
      if (scale <= 0) return;
      find(at, known.bounds, () => {
        put(kind, { frame: frameAt(at, p.turn), tint: p.tint, scale });
        also?.();
      });
    };

    const scenery = this.scenery?.get("realistic");
    const planted: Planted[] = [];
    const plant = (t: Block["trees"][number]): void => {
      if (!scenery) return;
      const scale = t.scale ?? 1;
      const { radius, top } = scenery.boundsOf("tree", t.variant);
      const bounds = { radius: radius * scale, top: top * scale };
      const at: V3 = [t.at[0], KERB_HEIGHT, t.at[1]];
      if (!inPicture(bounds)(at)) return;
      find(at, bounds, () =>
        planted.push({
          frame: frameAt(at, t.turn),
          look: { kind: "tree", variant: t.variant, tint: t.tint, scale },
        }),
      );
    };

    const walkers: WalkingPerson[] = [];
    const personSeen = inPicture(PERSON);
    const signals: { at: V3; turn: number; state: LightState }[] = [];
    const n = Math.ceil(reach / PITCH);
    const [i0, j0] = [Math.round(eye[0] / PITCH), Math.round(eye[2] / PITCH)];
    const near: Cell[] = [];
    for (let i = i0 - n; i <= i0 + n; i++)
      for (let j = j0 - n; j <= j0 + n; j++) {
        const cell = this.cell(i, j);
        const [x, z] = cell.block.centre;
        if (Math.hypot(x - eye[0], z - eye[2]) <= reach + 45) near.push(cell);
      }
    const crowds = new Map<string, { seen: V3; walker: WalkingPerson }[]>();
    const crowdOf = (i: number, j: number) => {
      const key = `${i},${j}`;
      let crowd = crowds.get(key);
      if (!crowd) {
        const all = walkersOf([i, j], k.crowd as number, eye, this.walked, PACE / c, effects.delay);
        crowd = all.map((w, who) => ({
          seen: w.seen,
          walker: {
            // The same person whoever else is in sight.
            who: Math.abs(31 * i + 17 * j + who),
            places: [{ frame: frameAt(w.seen, w.turn), velocity: inCamera(w.velocity) }],
            distance: w.distance,
          },
        }));
        crowds.set(key, crowd);
      }
      return crowd;
    };
    // First whole blocks, then what stands on those that can be seen.
    for (const { i, j, block: b, solids } of unhidden(eye, near)) {
      for (const solid of solids) found.push({ box: solid, solids: [solid] });
      const away = Math.hypot(b.centre[0] - eye[0], b.centre[1] - eye[2]);
      const tile: Placed = { at: b.centre, turn: 0, tint: [1, 1, 1] };
      still(`tile-${b.kind}`, tile, 0);
      if (away < 200) still("markings", tile, 0, 0.03);
      for (const h of b.buildings) still(`building-${h.style}`, h);
      if (b.tower) still("office", b.tower);
      if (b.fountain) still("fountain", b.fountain);
      for (const p of b.lamps) small("lamp", p);
      for (const p of b.benches) small("bench", p);
      for (const p of b.bins) small("bin", p);
      for (const p of b.parked) small(`vehicle-${p.style}`, p, 0);
      for (const t of b.trees) plant(t);
      if (away < 170)
        for (const { seen, walker } of crowdOf(i, j))
          if (personSeen(seen)) find(seen, PERSON, () => walkers.push(walker));
      // The signals on this block's corners, each across the crossing from the cars it is for.
      for (let q = 0; q < 4; q++) {
        const signal = signalAt(i, j, q);
        const at: V3 = [signal.at[0], KERB_HEIGHT, signal.at[1]];
        small("signal", signal, KERB_HEIGHT, () => {
          const ago = effects.delay ? Math.hypot(...at.map((p, a) => p - eye[a])) : 0;
          // Each lamp shows what it showed when its light set out.
          const driven = this.driven - (k.traffic as number) * ago;
          signals.push({ at, turn: q, state: lightState(q % 2 ? "x" : "z", driven) });
        });
      }
    }

    const traffic = k.traffic as number;
    this.cars = carsInSight(
      eye,
      this.driven,
      traffic,
      k.density as number,
      Math.min(reach, 260),
      effects.delay,
    );
    const squeeze = effects.contraction ? Math.sqrt(1 - traffic ** 2) : 1;
    // A car that comes towards you is seen that much longer than it is.
    const stretch = Math.max(1, squeeze / (effects.delay ? 1 - traffic : 1));
    const movingCasters: CityThings = new Map();
    for (const car of this.cars) {
      const kind = `vehicle-${car.style}`;
      const whole = this.city.bounds(kind);
      if (!whole) continue;
      const thing = (): Thing => ({
        frame: frameAt(car.seen, car.turn),
        rolled: this.rolled(car, traffic, squeeze, effects.delay),
        tint: PAINTS[car.paint],
        scale: 1,
        velocity: inCamera(car.velocity),
      });
      if (Math.hypot(car.seen[0] - eye[0], car.seen[2] - eye[2]) < MOVING_SHADOWS) {
        const list = movingCasters.get(kind);
        if (list) list.push(thing());
        else movingCasters.set(kind, [thing()]);
      }
      const bounds = { radius: whole.radius * stretch, top: whole.top };
      if (!inPicture(bounds)(car.seen)) continue;
      find(car.seen, bounds, () => put(kind, thing()));
    }
    for (const f of unhidden(eye, found)) f.draw?.();
    this.setBulbs(signals, frameAt, boost, bent);

    const from = { view: identity(), unit: 1, curvature: 0, boost: bent } as const;
    this.city.set(things, from);
    scenery?.set(from, planted);
    const people = this.people?.get("realistic");
    people?.set(from, { places: [], motion: STANDING }, walkers);

    const sun = inCamera(SUN);
    const up = inCamera([0, 1, 0]);
    this.sky!.set(up, sun);
    if (k.shadows) {
      const crowd = near
        .filter(({ block }) => {
          const [x, z] = block.centre;
          return Math.hypot(x - eye[0], z - eye[2]) < MOVING_SHADOWS;
        })
        .flatMap(({ i, j }) => crowdOf(i, j).map((w) => w.walker));
      const axes = [inCamera([1, 0, 0]), up, inCamera([0, 0, 1])] as const;
      this.castShadows(
        encoder,
        { axes, eye, laws: effects },
        movingCasters,
        scenery,
        people && { people, crowd },
      );
    } else {
      r.shadows!.hide();
    }
    r.render(
      encoder,
      target,
      {
        view: identity(),
        fovY,
        radius: 1,
        time: 0,
        fogColor: HAZE,
        fogDensity: 0.0012,
        endDistance: reach,
        lamp: { position: [...sun, 0], color: [0.62, 0.6, 0.55], atInfinity: true },
        headlight: 0.12,
        ambient: 0.42,
        figureFill: 0.12,
        antipodal: false,
        curvature: 0,
        maxDistance: 1.5 * reach,
        boost: { ...boost, doppler: k.doppler as boolean },
        light: {
          beaming: k.beaming as boolean,
          exposure: this.exposure(boost, fovY),
          effects,
        },
      },
      this.bulb && this.bulbs ? [{ mesh: this.bulb, instances: this.bulbs }] : [],
      undefined,
      // The houses first, which hide most of the rest, and the sky where nothing else is.
      [
        ...this.city.drawers,
        ...(scenery ? [scenery.drawer] : []),
        ...(people ? this.people!.drawers : []),
        this.sky!,
      ],
    );
  }

  /** Draws the shadow maps: what moves every time, what stands still only where it is needed. */
  private castShadows(
    encoder: GPUCommandEncoder,
    view: ShadowView,
    cars: CityThings,
    scenery?: Scenery,
    walking?: { readonly people: People; readonly crowd: readonly WalkingPerson[] },
  ): void {
    const shadows = this.renderer!.shadows!;
    const city = this.city!;
    const solid = [...city.drawers, ...(scenery ? [scenery.drawer] : [])];
    for (const due of shadows.due(view, `${city.ready} ${scenery !== undefined}`)) {
      this.stillShadows(due, scenery);
      shadows.draw(encoder, due.part, solid);
    }
    shadows.look(view);
    city.cast("moving", cars);
    walking?.people.cast(walking.crowd);
    shadows.draw(encoder, "moving", [...city.drawers, ...(walking ? this.people!.drawers : [])]);
  }

  /** Gives everything that stands in this part of the shadow map to those who draw it. */
  private stillShadows({ part, middle, half }: DuePart, scenery?: Scenery): void {
    const things: CityThings = new Map();
    const planted: Planted[] = [];
    const origin: V3 = [middle[0], 0, middle[1]];
    const reach = half + SHADOW_MARGIN;
    const on = ([x, z]: readonly [number, number]): boolean =>
      Math.abs(x - middle[0]) < reach && Math.abs(z - middle[1]) < reach;
    const put = (kind: string, p: Placed, y = KERB_HEIGHT): void => {
      if (!on(p.at)) return;
      const frame = placed([p.at[0], y, p.at[1]], p.turn, origin);
      const thing = { frame, tint: p.tint, scale: p.scale ?? 1 };
      const list = things.get(kind);
      if (list) list.push(thing);
      else things.set(kind, [thing]);
    };
    const [i0, i1, j0, j1] = [middle[0], middle[1]].flatMap((x) => [
      Math.round((x - reach) / PITCH),
      Math.round((x + reach) / PITCH),
    ]);
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const b = this.cell(i, j).block;
        for (const h of b.buildings) put(`building-${h.style}`, h);
        if (b.tower) put("office", b.tower);
        if (b.fountain) put("fountain", b.fountain);
        for (const p of b.parked) put(`vehicle-${p.style}`, p, 0);
        for (const t of b.trees)
          if (on(t.at))
            planted.push({
              frame: placed([t.at[0], KERB_HEIGHT, t.at[1]], t.turn, origin),
              look: { kind: "tree", variant: t.variant, tint: t.tint, scale: t.scale ?? 1 },
            });
        // Too thin to be seen on the coarse map.
        if (part === "far") continue;
        for (const p of b.lamps) put("lamp", p);
        for (const p of b.benches) put("bench", p);
        for (const p of b.bins) put("bin", p);
        for (let q = 0; q < 4; q++) put("signal", signalAt(i, j, q));
      }
    this.city!.cast(part, things);
    scenery?.cast(part, planted);
  }

  /** The angle of a car's wheels when the light left that shows it; the street is shorter to it. */
  private rolled(car: Car, traffic: number, squeeze: number, delay: boolean): number {
    const ago = delay ? Math.hypot(...car.seen.map((x, i) => x - this.eye[i])) : 0;
    const metres = (this.driven - traffic * ago) * squeeze;
    return (metres / WHEELS[car.style] + car.paint) % (2 * Math.PI);
  }

  private readonly bulbData = new Float32Array(FLOATS_PER_INSTANCE * 4096);

  private setBulbs(
    signals: readonly { at: V3; turn: number; state: LightState }[],
    frameAt: (at: V3, turn: number) => Mat4,
    boost: LightBoost,
    bent: LightBoost,
  ): void {
    let n = 0;
    for (const s of signals) {
      const a = (Math.PI / 2) * s.turn;
      const y = SIGNAL.heights[LAMP_ORDER.indexOf(s.state)];
      const out = SIGNAL.out;
      const frame = frameAt(
        [s.at[0] + out * Math.sin(a), s.at[1] + y, s.at[2] + out * Math.cos(a)],
        s.turn,
      );
      const x: V3 = [frame[12], frame[13], frame[14]];
      const d = Math.hypot(...x);
      const D = dopplerOf(boost, x);
      if (d * dopplerOf(bent, x) > SMALL || (n + 1) * FLOATS_PER_INSTANCE > this.bulbData.length)
        continue;
      const [nm, power] = LAMPS[s.state];
      if (s.state === "red" && nm / D < 545 && nm / D > 490 && d < 60) this.reached.push("green");
      this.bulbData.set(frame, n * FLOATS_PER_INSTANCE);
      this.bulbData.set([nm, power, 0, SPECTRAL_LINE], n * FLOATS_PER_INSTANCE + 16);
      n++;
    }
    this.bulbs?.write(this.bulbData, n);
  }

  /** What the light is multiplied by before it reaches the screen. */
  private exposure(boost: LightBoost, fovY: number): number {
    const k = this.k;
    let adapted = 1;
    if (k.adapt && k.doppler && k.beaming && boost.gamma > 1) {
      // Average brightness of a white wall over the picture, as the eye would take it in.
      const [ty, tx] = [Math.tan(fovY / 2), Math.tan(fovY / 2) * this.aspect];
      let sum = 0;
      const n = 6;
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          const seen = unit([tx * ((2 * i + 1) / n - 1), ty * ((2 * j + 1) / n - 1), -1]);
          const D = k.aberration
            ? 1 / (boost.gamma - dot(boost.u, seen))
            : boost.gamma + dot(boost.u, seen);
          sum += whiteAt(D, k.heat as boolean) / (n * n);
        }
      // Eyes adapt to glare readily, but only so far to the dark.
      adapted = 1 / Math.max(sum, 1 / 30);
    }
    return adapted * 2 ** (k.exposure as number);
  }

  diagram(d: DiagramContext): void {
    const fovY = ((this.k.fov as number) * Math.PI) / 180;
    drawCityMap(d, {
      eye: this.eye,
      ahead: [Math.sin(this.yaw), -Math.cos(this.yaw)],
      fovX: 2 * Math.atan(Math.tan(fovY / 2) * this.aspect),
      velocity: this.observer(),
      cars: this.cars,
    });
  }

  dispose(): void {
    this.people?.dispose();
    this.scenery?.dispose();
    this.city?.dispose();
    this.sky?.dispose();
    this.materials?.dispose();
    this.pictures?.dispose();
    this.bulbs?.destroy();
    this.renderer?.dispose();
  }
}
