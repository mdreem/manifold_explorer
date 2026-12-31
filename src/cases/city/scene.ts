import type { CityThings } from "../../city/drawer";
import {
  type Board,
  CLOCK_KELVIN,
  FACE,
  HOME_CLOCK,
  ROOF_CLOCK,
  STREET_CLOCK,
  strokesOf,
} from "../../city/clock";
import { SIGNAL } from "../../city/furniture";
import { type Box, boxRound, unhidden } from "../../city/horizon";
import { PAINTS, type Placed } from "../../city/plan";
import { KERB, KERB_HEIGHT, PITCH } from "../../city/street";
import { type Car, type LightState, carsInSight, walkersOf } from "../../city/traffic";
import { VEHICLES } from "../../city/vehicle";
import { type LightBoost, dopplerOf } from "../../math/boost";
import { type Mat4, identity } from "../../math/mat4";
import { sightTest } from "../../math/sight";
import { FLAT } from "../../math/space";
import type { WalkingPerson } from "../../people/people";
import { type V3, lookBack } from "../../relativity/worldline";
import type { Effects } from "../../render/curved/renderer";
import type { DuePart } from "../../render/curved/sun-shadows";
import type { Thing } from "../../render/curved/textured";
import type { Bounds } from "../../render/curved/textured-mesh";
import type { Planted } from "../../scenery/look";
import { type Cell, type Cells, signalAt } from "./cells";
import type { CityKnobs } from "./knobs";
import { type CameraAxes, type CitySim, PACE, alongAxes } from "./sim";

/**
 * What a picture of the city consists of. This is worked out from the simulation alone, so that
 * tests can look at it; the view (view.ts) hands it to the graphics card.
 */

/** Small things vanish at this apparent distance (m), after shrinking from 85 % of it on. */
const SMALL = 130;
/** How far away what moves still casts a shadow (m). */
const MOVING_SHADOWS = 100;
/** How far things may stand from the edge of a map and still throw a shadow onto it (m). */
const SHADOW_MARGIN = 45;
const PERSON: Bounds = { radius: 0.9, top: 2.1 };
/** The way round a block, with the people on it. */
const PAVEMENT: Bounds = { radius: Math.SQRT2 * KERB, top: PERSON.top };
const NONE: readonly Box[] = [];
const WHEELS = Object.values(VEHICLES).map((v) => v.wheel);

/** Wavelength (nm) and strength of the signals' lamps: light of a single colour. */
const LAMPS: Record<LightState, readonly [nm: number, power: number]> = {
  red: [632, 0.9],
  amber: [592, 0.5],
  green: [512, 0.8],
};
/** The traveller's car. */
const TAXI = { style: 1, paint: 3 } as const;
const LAMP_ORDER: readonly LightState[] = ["red", "amber", "green"];

/** The camera of one picture. */
export interface CityCamera {
  readonly eye: V3;
  readonly axes: CameraAxes;
  /** The observer's motion, in camera axes. */
  readonly boost: LightBoost;
  /** What aberration does to the picture: `boost`, or rest where it is switched off. */
  readonly bent: LightBoost;
  readonly effects: Effects;
  /** Vertical field of view (rad), and width over height. */
  readonly fovY: number;
  readonly aspect: number;
}

export function cameraOf(sim: CitySim, aspect: number): CityCamera {
  const { aberration, delay, contraction, heat, fov } = sim.k;
  const { axes, boost } = sim.observer();
  return {
    eye: sim.eye,
    axes,
    boost,
    bent: aberration ? boost : { u: [0, 0, 0], gamma: 1 },
    effects: { aberration, delay, contraction, heat },
    fovY: (fov * Math.PI) / 180,
    aspect,
  };
}

/** How large things are, as far as they are made yet. */
export interface Sizes {
  thing(kind: string): Bounds | undefined;
  /** A tree of scale 1. */
  tree(variant: number): Bounds | undefined;
}

/** A lamp that is lit in a traffic signal. */
export interface Bulb {
  readonly frame: Mat4;
  readonly nm: number;
  readonly power: number;
}

/** A lit bar of a clock's figures. */
export interface LitBar {
  /** Of a square with sides of 1 in the plane z = 0. */
  readonly frame: Mat4;
  /** Temperature (K) of its light as it is seen in the city: another if the clock moves. */
  readonly kelvin: number;
}

/** The twin who waits at home. */
export interface WaitingTwin {
  readonly frame: Mat4;
  /** Seconds that they have been standing. */
  readonly time: number;
}

/** Everything in one picture, in camera coordinates. */
export interface CityScene {
  readonly things: CityThings;
  readonly trees: readonly Planted[];
  readonly walkers: readonly WalkingPerson[];
  readonly bulbs: readonly Bulb[];
  readonly figures: readonly LitBar[];
  readonly twin?: WaitingTwin;
  /** What moves and casts a shadow, in the picture or not. */
  readonly casters: { readonly cars: CityThings; readonly people: readonly WalkingPerson[] };
  /** All cars that are not lost in the haze, for the map. */
  readonly cars: readonly Car[];
  /** A red light close by looks green. */
  readonly redLooksGreen: boolean;
}

/** Something in the picture, and how to have it drawn if nothing hides it. */
interface Found {
  readonly box: Box;
  readonly solids: readonly Box[];
  readonly draw?: () => void;
}

interface Walker {
  readonly seen: V3;
  /** Worked out only for those who are drawn or cast a shadow. */
  readonly walker: () => WalkingPerson;
}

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

function put(things: CityThings, kind: string, thing: Thing): void {
  const list = things.get(kind);
  if (list) list.push(thing);
  else things.set(kind, [thing]);
}

const distance = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** Distance over the ground. */
const across = ([x, , z]: V3, [u, v]: readonly [number, number]): number =>
  Math.hypot(u - x, v - z);

export function sceneOf(sim: CitySim, cells: Cells, camera: CityCamera, sizes: Sizes): CityScene {
  return new Gathering(sim, cells, camera, sizes).scene();
}

/** Collects the things of one picture. */
class Gathering {
  private readonly k: CityKnobs;
  /** All that is in the picture; what buildings hide is taken out before it is drawn. */
  private readonly found: Found[] = [];
  private readonly things: CityThings = new Map();
  private readonly trees: Planted[] = [];
  private readonly walkers: WalkingPerson[] = [];
  private readonly bulbs: Bulb[] = [];
  private readonly figures: LitBar[] = [];
  private redLooksGreen = false;
  private readonly crowds = new Map<Cell, readonly Walker[]>();
  private readonly kinds = new Map<
    string,
    { readonly bounds: Bounds; readonly seen: (at: V3) => boolean } | undefined
  >();

  constructor(
    private readonly sim: CitySim,
    private readonly cells: Cells,
    private readonly camera: CityCamera,
    private readonly sizes: Sizes,
  ) {
    this.k = sim.k;
  }

  scene(): CityScene {
    const near = this.blocksNear();
    // First whole blocks, then what stands on those that can be seen.
    for (const cell of unhidden(this.camera.eye, near)) this.addBlock(cell);
    this.addCrowds(near);
    const { cars, casters } = this.addCars();
    const twin = this.addTwins(casters);
    for (const f of unhidden(this.camera.eye, this.found)) f.draw?.();
    return {
      things: this.things,
      trees: this.trees,
      walkers: this.walkers,
      bulbs: this.bulbs,
      figures: this.figures,
      twin,
      casters: { cars: casters, people: this.k.shadows ? this.castingPeople(near) : [] },
      cars,
      redLooksGreen: this.redLooksGreen,
    };
  }

  private blocksNear(): Cell[] {
    const { eye } = this.camera;
    const { reach } = this.k;
    const n = Math.ceil(reach / PITCH);
    const [i0, j0] = [Math.round(eye[0] / PITCH), Math.round(eye[2] / PITCH)];
    const near: Cell[] = [];
    for (let i = i0 - n; i <= i0 + n; i++)
      for (let j = j0 - n; j <= j0 + n; j++) {
        const cell = this.cells.at(i, j);
        if (across(eye, cell.block.centre) <= reach + 45) near.push(cell);
      }
    return near;
  }

  private addBlock(cell: Cell): void {
    const { block: b, solids } = cell;
    for (const solid of solids) this.found.push({ box: solid, solids: [solid] });
    const away = across(this.camera.eye, b.centre);
    const tile: Placed = { at: b.centre, turn: 0, tint: [1, 1, 1] };
    this.addLarge(`tile-${b.kind}`, tile, 0);
    if (away < 200) this.addLarge("markings", tile, 0, 0.03);
    for (const h of b.buildings) this.addLarge(`building-${h.style}`, h);
    if (b.tower) this.addLarge("office", b.tower);
    if (b.fountain) this.addLarge("fountain", b.fountain);
    for (const p of b.lamps) this.addSmall("lamp", p);
    for (const p of b.benches) this.addSmall("bench", p);
    for (const p of b.bins) this.addSmall("bin", p);
    for (const p of b.parked) this.addSmall(`vehicle-${p.style}`, p, 0);
    for (const t of b.trees) this.addTree(t);
    // The signals on this block's corners, each across the crossing from the cars it is for.
    for (let q = 0; q < 4; q++) {
      const signal = signalAt(cell.i, cell.j, q);
      this.addSmall("signal", signal, KERB_HEIGHT, () => this.light(signal, q));
    }
  }

  private inCamera(v: V3): V3 {
    return alongAxes(this.camera.axes, v);
  }

  /** Where something stands, in camera coordinates. */
  private frameAt(at: V3, turn: number): Mat4 {
    return placed(at, turn, this.camera.eye, (v) => this.inCamera(v));
  }

  /** Whether something with these bounds, standing at a place, is in the picture. */
  private inPicture({ radius, top }: Bounds): (at: V3) => boolean {
    const { eye, fovY, aspect, bent } = this.camera;
    const sight = { fovY, aspect, distance: this.k.reach, boost: bent };
    const test = sightTest(FLAT, sight, Math.hypot(radius, top / 2));
    return ([x, y, z]) => test(...this.inCamera([x - eye[0], y + top / 2 - eye[1], z - eye[2]]));
  }

  private find(at: V3, { radius, top }: Bounds, draw: () => void): void {
    this.found.push({ box: boxRound(at[0], at[2], radius, at[1] + top), draw, solids: NONE });
  }

  /** The bounds of a kind of thing that is in the picture when it stands at this place. */
  private boundsIfSeen(kind: string, at: V3): Bounds | undefined {
    if (!this.kinds.has(kind)) {
      const bounds = this.sizes.thing(kind);
      this.kinds.set(kind, bounds && { bounds, seen: this.inPicture(bounds) });
    }
    const known = this.kinds.get(kind);
    return known?.seen(at) ? known.bounds : undefined;
  }

  private addLarge(kind: string, p: Placed, y = KERB_HEIGHT, nearer = 0, also?: () => void): void {
    const at: V3 = [p.at[0], y, p.at[1]];
    const bounds = this.boundsIfSeen(kind, at);
    if (!bounds) return;
    this.find(at, bounds, () => {
      const frame = this.frameAt(at, p.turn);
      put(this.things, kind, { frame, tint: p.tint, scale: p.scale ?? 1, nearer });
      also?.();
    });
  }

  /** As `addLarge`, for things that shrink away far off. */
  private addSmall(kind: string, p: Placed, y = KERB_HEIGHT, also?: () => void): void {
    const at: V3 = [p.at[0], y, p.at[1]];
    const bounds = this.boundsIfSeen(kind, at);
    if (!bounds) return;
    const { eye } = this.camera;
    const x = this.inCamera([at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]]);
    const scale = Math.min(1, (SMALL - this.apparent(x)) / (0.15 * SMALL)) * (p.scale ?? 1);
    if (scale <= 0) return;
    this.find(at, bounds, () => {
      put(this.things, kind, { frame: this.frameAt(at, p.turn), tint: p.tint, scale });
      also?.();
    });
  }

  /** How far away something at x (camera coordinates) looks. */
  private apparent(x: V3): number {
    return Math.hypot(...x) * dopplerOf(this.camera.bent, x);
  }

  private addTree(t: Cell["block"]["trees"][number]): void {
    const whole = this.sizes.tree(t.variant);
    if (!whole) return;
    const scale = t.scale ?? 1;
    const bounds = { radius: whole.radius * scale, top: whole.top * scale };
    const at: V3 = [t.at[0], KERB_HEIGHT, t.at[1]];
    if (!this.inPicture(bounds)(at)) return;
    this.find(at, bounds, () => this.trees.push(planted(t, this.frameAt(at, t.turn))));
  }

  private crowdOf(cell: Cell): readonly Walker[] {
    let crowd = this.crowds.get(cell);
    if (!crowd) {
      const { i, j } = cell;
      const { crowd: count, c, delay } = this.k;
      const all = walkersOf([i, j], count, this.camera.eye, this.sim.walked, PACE / c, delay);
      crowd = all.map((w, who) => ({
        seen: w.seen,
        walker: () => ({
          // The same person whoever else is in sight.
          who: Math.abs(31 * i + 17 * j + who),
          places: [{ frame: this.frameAt(w.seen, w.turn), velocity: this.inCamera(w.velocity) }],
          distance: w.distance,
        }),
      }));
      this.crowds.set(cell, crowd);
    }
    return crowd;
  }

  /** The people of the blocks whose pavement can be seen, which is far fewer than their roofs. */
  private addCrowds(near: readonly Cell[]): void {
    const around = this.inPicture(PAVEMENT);
    const seen = this.inPicture(PERSON);
    const pavements = near.map((cell) => {
      const [x, z] = cell.block.centre;
      return { cell, solids: cell.solids, box: boxRound(x, z, KERB, KERB_HEIGHT + PERSON.top) };
    });
    for (const { cell } of unhidden(this.camera.eye, pavements)) {
      const [x, z] = cell.block.centre;
      if (!around([x, KERB_HEIGHT, z])) continue;
      for (const w of this.crowdOf(cell))
        if (seen(w.seen)) this.find(w.seen, PERSON, () => this.walkers.push(w.walker()));
    }
  }

  private castingPeople(near: readonly Cell[]): WalkingPerson[] {
    return near
      .filter((cell) => across(this.camera.eye, cell.block.centre) < MOVING_SHADOWS)
      .flatMap((cell) => this.crowdOf(cell).map((w) => w.walker()));
  }

  /** Metres that light has come from a place, or none if it needs no time. */
  private ago(from: V3): number {
    return this.k.delay ? distance(from, this.camera.eye) : 0;
  }

  /** Lights the lamp of a signal: the one that was lit when its light set out. */
  private light(signal: Placed, q: number): void {
    const { turn } = signal;
    const [x, z] = signal.at;
    const state = this.sim.light(q % 2 ? "x" : "z", this.ago([x, KERB_HEIGHT, z]));
    const a = (Math.PI / 2) * turn;
    const y = KERB_HEIGHT + SIGNAL.heights[LAMP_ORDER.indexOf(state)];
    const out = SIGNAL.out;
    const frame = this.frameAt([x + out * Math.sin(a), y, z + out * Math.cos(a)], turn);
    const at: V3 = [frame[12], frame[13], frame[14]];
    if (this.apparent(at) > SMALL) return;
    const [nm, power] = LAMPS[state];
    const seen = nm / dopplerOf(this.camera.boost, at);
    if (this.k.doppler && state === "red" && seen < 545 && seen > 490 && Math.hypot(...at) < 60)
      this.redLooksGreen = true;
    this.bulbs.push({ frame, nm, power });
  }

  private addCars(): { cars: readonly Car[]; casters: CityThings } {
    const { sim } = this;
    const { eye } = this.camera;
    const { traffic, density, reach, delay, contraction } = this.k;
    const cars = carsInSight(eye, sim.driven, traffic, density, reach, delay);
    const squeeze = contraction ? Math.sqrt(1 - traffic ** 2) : 1;
    // A car that comes towards you is seen that much longer than it is.
    const stretch = Math.max(1, squeeze / (delay ? 1 - traffic : 1));
    const casters: CityThings = new Map();
    for (const car of cars) {
      const kind = `vehicle-${car.style}`;
      const whole = this.sizes.thing(kind);
      if (!whole) continue;
      const thing = (): Thing => ({
        frame: this.frameAt(car.seen, car.turn),
        rolled: this.rolled(car, squeeze),
        tint: PAINTS[car.paint],
        scale: 1,
        velocity: this.inCamera(car.velocity),
      });
      if (across(eye, [car.seen[0], car.seen[2]]) < MOVING_SHADOWS) put(casters, kind, thing());
      const bounds = { radius: whole.radius * stretch, top: whole.top };
      if (!this.inPicture(bounds)(car.seen)) continue;
      this.find(car.seen, bounds, () => put(this.things, kind, thing()));
    }
    return { cars, casters };
  }

  /** The clocks of the twins' trip, and whichever twin you are not. */
  private addTwins(casters: CityThings): WaitingTwin | undefined {
    const { twins } = this.sim;
    if (!twins) return undefined;
    const clock = (kind: string, board: Board, at: V3): void =>
      this.addLarge(kind, { at: [at[0], at[2]], turn: 0, tint: [1, 1, 1] }, 0, 0, () =>
        this.addFigures(board, at, twins.cityClock(at)),
      );
    clock("clock-home", HOME_CLOCK, twins.homeClock);
    for (const at of twins.streetClocks()) clock("clock-street", STREET_CLOCK, at);
    const waiting = twins.twin();
    if (waiting) return { frame: this.frameAt(waiting.at, 0), time: waiting.time };

    const { moment, at, onTheWayBack } = twins.car();
    const turn = onTheWayBack ? 2 : 0;
    const velocity: V3 = [0, 0, -moment.speed];
    const away = moment.away * this.k.c;
    const metres = onTheWayBack ? 2 * twins.trip.turn.away * this.k.c - away : away;
    const squeeze = this.k.contraction ? Math.sqrt(1 - moment.speed ** 2) : 1;
    const thing: Thing = {
      frame: this.frameAt(at, turn),
      rolled: ((metres * squeeze) / WHEELS[TAXI.style]) % (2 * Math.PI),
      tint: PAINTS[TAXI.paint],
      scale: 1,
      velocity: this.inCamera(velocity),
    };
    for (const kind of [`vehicle-${TAXI.style}`, "clock-roof"]) {
      const whole = this.sizes.thing(kind);
      if (!whole) continue;
      put(casters, kind, thing);
      const stretch = 1 / (1 - Math.abs(moment.speed));
      if (this.inPicture({ radius: whole.radius * stretch, top: whole.top })(at))
        put(this.things, kind, thing);
    }
    this.addFigures(ROOF_CLOCK, at, twins.roofClock, velocity);
    return undefined;
  }

  /** Lights both faces of a clock whose foot is seen at a place. */
  private addFigures(board: Board, foot: V3, seconds: number, v: V3 = [0, 0, 0]): void {
    const { eye, effects } = this.camera;
    const from: V3 = [foot[0] - eye[0], foot[1] - eye[1], foot[2] - eye[2]];
    const moving = v[2] !== 0;
    // Where the foot would be now if it went on as it did when its light left.
    const gone = moving && effects.delay ? Math.hypot(...from) : 0;
    for (const face of [1, -1])
      for (const [x, y, width, height] of strokesOf(seconds)) {
        const now: V3 = [
          from[0] + face * x * board.size,
          from[1] + board.y + y * board.size,
          from[2] + face * FACE + v[2] * gone,
        ];
        // Each bar has its own way to the eye, so its light left at a time of its own.
        const ago = moving && effects.delay ? lookBack(now, v) : 0;
        const at: V3 = [now[0], now[1], now[2] - v[2] * ago];
        const frame = identity();
        frame.set(this.inCamera([face * width * board.size, 0, 0]), 0);
        frame.set(this.inCamera([0, height * board.size, 0]), 4);
        frame.set(this.inCamera([0, 0, face]), 8);
        frame.set(this.inCamera(at), 12);
        this.figures.push({ frame, kelvin: CLOCK_KELVIN * this.shiftOfMoving(at, v) });
      }
  }

  /** The shift of light that comes to the eye, at rest, from something moving at `v` seen at x. */
  private shiftOfMoving(x: V3, v: V3): number {
    if (!this.k.doppler) return 1;
    const towards = -(x[0] * v[0] + x[1] * v[1] + x[2] * v[2]) / Math.hypot(...x);
    return Math.sqrt(1 - Math.hypot(...v) ** 2) / (1 - towards);
  }

  /** The angle of a car's wheels when the light left that shows it; the street is shorter to it. */
  private rolled(car: Car, squeeze: number): number {
    const metres = (this.sim.driven - this.k.traffic * this.ago(car.seen)) * squeeze;
    return (metres / WHEELS[car.style] + car.paint) % (2 * Math.PI);
  }
}

const planted = (t: Cell["block"]["trees"][number], frame: Mat4): Planted => ({
  frame,
  look: { kind: "tree", variant: t.variant, tint: t.tint, scale: t.scale ?? 1 },
});

/** What stands still and casts a shadow onto this part of the shadow map, around its middle. */
export function standingOn(
  { part, middle, half }: DuePart,
  cells: Cells,
): { readonly things: CityThings; readonly trees: readonly Planted[] } {
  const things: CityThings = new Map();
  const trees: Planted[] = [];
  const origin: V3 = [middle[0], 0, middle[1]];
  const reach = half + SHADOW_MARGIN;
  const on = ([x, z]: readonly [number, number]): boolean =>
    Math.abs(x - middle[0]) < reach && Math.abs(z - middle[1]) < reach;
  const add = (kind: string, p: Placed, y = KERB_HEIGHT): void => {
    if (!on(p.at)) return;
    const frame = placed([p.at[0], y, p.at[1]], p.turn, origin);
    put(things, kind, { frame, tint: p.tint, scale: p.scale ?? 1 });
  };
  const [i0, i1, j0, j1] = middle.flatMap((x) => [
    Math.round((x - reach) / PITCH),
    Math.round((x + reach) / PITCH),
  ]);
  for (let i = i0; i <= i1; i++)
    for (let j = j0; j <= j1; j++) {
      const b = cells.at(i, j).block;
      for (const h of b.buildings) add(`building-${h.style}`, h);
      if (b.tower) add("office", b.tower);
      if (b.fountain) add("fountain", b.fountain);
      for (const p of b.parked) add(`vehicle-${p.style}`, p, 0);
      for (const t of b.trees)
        if (on(t.at))
          trees.push(planted(t, placed([t.at[0], KERB_HEIGHT, t.at[1]], t.turn, origin)));
      // Too thin to be seen on the coarse map.
      if (part === "far") continue;
      for (const p of b.lamps) add("lamp", p);
      for (const p of b.benches) add("bench", p);
      for (const p of b.bins) add("bin", p);
      for (let q = 0; q < 4; q++) add("signal", signalAt(i, j, q));
    }
  return { things, trees };
}
