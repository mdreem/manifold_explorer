import { MATERIAL_EMISSIVE, MATERIAL_LIT } from "../../render/curved/instances";
import type { About } from "../../shell/controls";
import { EZ_TREE, ROCKETBOX } from "../../shell/credits";
import { baseFrame, flatFloor, turnRight } from "../../ground/frame-ground";
import { Cover } from "../../quotient/cover";
import { copies as quotientCopies, buildQuotient, wrap } from "../../quotient/quotients";
import { bumpsOf } from "../../ground/meadow";
import { latticeWaves } from "../../ground/relief";
import { Terrain, flatChart } from "../../ground/terrain";
import { column, identity, multiply } from "../../math/mat4";
import { type Vec4, vec4 } from "../../math/vec4";
import type { KnobDef, KnobValues } from "../../shell/case";
import {
  EDGE_COLOURS,
  drawPolygon,
  edge,
  inside,
  letter,
  onPlate,
  plateFrame,
  plates,
  tiles,
  trays,
} from "./plates";
import { scatterProps } from "./props";
import { GroundWalkCase, type Prop, type WorldSetup, walkKnobs } from "./walk-case";

const KINDS = { "three-torus": 2, "half-turn": 2, "mirror-flip": 1 } as const;
/** What the plates of the floor are made of, one colour per universe. */
const PLATE_COLOURS = {
  "three-torus": [0.13, 0.36, 0.62],
  "half-turn": [0.72, 0.3, 0.12],
  "mirror-flip": [0.42, 0.22, 0.6],
} as const;
const LETTER_COLOUR = [0.98, 0.96, 0.9];
const TILE_COLOURS = [
  [0.36, 0.52, 0.34],
  [0.3, 0.44, 0.29],
];
const MAP_TITLES = {
  "three-torus": "Torus floor. Next floor up: the same",
  "half-turn": "Torus floor. Next floor up: turned by 180°",
  "mirror-flip": "Klein-bottle floor. Red edge: glued reversed",
} as const;

/**
 * Walking on the floor of a closed flat universe. The floor is perpendicular to the axis the
 * gluings twist about, so "down" survives every crossing. Overhead you see the floor of the next
 * copy from below. It is cut into plates, with gaps through which you see further, up and down
 * (plates.ts). In the half-turn space the copies overhead are turned round, and with the mirror
 * flip the floor is a Klein bottle: walk far enough and you come back mirrored.
 */
export class TorusFloorCase extends GroundWalkCase {
  readonly knobs: readonly KnobDef[] = [
    {
      kind: "select",
      key: "space",
      hint: "How opposite walls are glued: straight across, with a half turn, or mirrored.",
      primary: true,
      label: "Universe",
      options: {
        "3-torus": "three-torus",
        "Half-turn space": "half-turn",
        "Mirror flip (Klein-bottle floor)": "mirror-flip",
      },
      default: "three-torus",
      // Each has its own sky, to tell them apart at a glance.
      presets: {
        "three-torus": { fogColor: "#bcd3ea" },
        "half-turn": { fogColor: "#f1d2b4" },
        "mirror-flip": { fogColor: "#cfc3ea" },
      },
    },
    {
      kind: "number",
      key: "size",
      basic: true,
      hint: "Side of the cube. Walk this far and you are back where you started.",
      label: "Cube side L (m)",
      min: 6,
      max: 60,
      step: 1,
      default: 16,
    },
    {
      kind: "number",
      key: "reach",
      hint: "How far you see. Copies of the cube fade out towards this distance.",
      label: "View distance (× L)",
      min: 1,
      max: 8,
      step: 0.1,
      default: 5,
    },
    {
      kind: "number",
      key: "gap",
      basic: true,
      hint: "Gaps between the plates of the floor, to see the floors below and above. You can walk across them.",
      label: "Gaps in the floor (m)",
      min: 0,
      max: 3,
      step: 0.1,
      default: 1.5,
    },
    {
      kind: "boolean",
      key: "edges",
      basic: true,
      hint: "Arrows along the glued edges of the cell, and a post up to the next floor. Where a copy is turned or mirrored, its arrows point the other way.",
      label: "Show glued edges",
      default: true,
    },
    ...walkKnobs({ fog: 0.01, fogColor: "#bcd3ea", crowd: 8 }),
  ];
  // The floor is flat and seen from below, so nothing may hang out of it.
  protected override readonly footing = 0.02;
  protected override readonly curvature = 0;
  readonly about: About = {
    title: "3-torus floor: walking in a closed flat universe",
    summary:
      "The floor is part of a finite flat universe whose opposite walls are glued together. Walk off one edge and you come back at the other; overhead you see the floor of the next copy from below, and through the gaps the one under you. The letter F under each floor shows how that copy is placed: the same way in the 3-torus, upside down in the half-turn space, and in mirrored rows with the mirror flip, whose floor is a Klein bottle.",
    tryThis: [
      "Look up and read the letters: upright, upside down or mirrored, depending on the universe.",
      "Follow the red and blue arrows: edges with the same arrows are the same edge.",
      "Pick the mirror flip and walk until you come back mirrored.",
      "Set gravity to 0, jump, and float up into the copy above.",
      "Press F to take off and fly up through the ceiling into the next copy.",
    ],
    credits: [ROCKETBOX, EZ_TREE],
  };

  protected setupKey(k: KnobValues): string {
    return ["space", "size", "reach", "gap", "edges", "ground", "bumps"].map((x) => k[x]).join("|");
  }

  protected setup(k: KnobValues): WorldSetup {
    const kind =
      (k.space as keyof typeof KINDS) in KINDS ? (k.space as keyof typeof KINDS) : "three-torus";
    const up = KINDS[kind];
    const colour = PLATE_COLOURS[kind];
    const L = k.size as number;
    const q = buildQuotient(kind, { size: L, p: 2 });
    const near = quotientCopies(q, 1.5 * L).map((c) => c.g);
    const surface = flatFloor({ up, size: L, wrap: (m) => wrap(q, m).moved, near });
    const reach = (k.reach as number) * L;
    const cover = new Cover(q);
    // One copy holds a floor through the centre with trees up to its edge, and people anywhere.
    const content = Math.max(Math.hypot(L / Math.SQRT2 + 5, 9), q.circumradius + 2);
    const across = [0, 1, 2].filter((i) => i !== up);
    const floor = baseFrame(up);
    const coords = (p: Vec4): [number, number] => [p[across[0]], p[across[1]]];
    const bumps = bumpsOf(k);
    const upwards = column(floor, 1);
    const onFloor = (x: number, z: number, w: number): Vec4 => {
      const p = vec4(0, 0, 0, w);
      p[across[0]] = x;
      p[across[1]] = z;
      return p;
    };
    const all = plates(L, k.gap as number);
    const chart = flatChart({
      parts: inside(all),
      space: surface.space,
      unit: 1,
      size: L,
      coords,
      point: (x, z) => onFloor(x, z, 1),
      up: () => upwards,
      along: (_x, _z, dx, dz) => onFloor(dx, dz, 0),
      images: (p) => surface.images(p),
      waves: (band, count, rnd) => latticeWaves(L, band, count, rnd, kind === "mirror-flip"),
    });
    const start = plateFrame(floor, chart, all[all.length / 2 + Math.sqrt(all.length) / 2]);
    const scattered = scatterProps(
      surface,
      start,
      1,
      L * L,
      5,
      (houses) => (bumps === undefined ? undefined : new Terrain(chart, bumps, houses)),
      {
        house: (rnd) =>
          multiply(
            plateFrame(floor, chart, all[Math.floor(rnd() * all.length)]),
            turnRight((Math.PI / 2) * Math.floor(4 * rnd())),
          ),
        fits: (f) => onPlate(all, chart.at(column(f, 3)), Math.min(0.6, all[0].half / 2)),
        // Few, so that they do not hide the floors above.
        perTree: 64,
      },
    );
    const { terrain } = scattered;
    const height = (c: readonly [number, number, number]): number => terrain?.height(c) ?? 0;
    const back = Math.sign(coords(column(floor, 2))[1]);
    const once = (mesh: Prop["mesh"], colour: readonly number[], material: number): Prop => ({
      mesh,
      models: [identity()],
      colours: [colour],
      material,
    });
    const sun = vec4(0, 0, 0, 0);
    sun[up] = 1;
    // The gluings must leave the sun where it is, or it would jump when you cross a wall: the
    // half turn allows only straight up, the mirror nothing along x.
    if (kind === "three-torus") sun[across[0]] = 0.35;
    if (kind !== "half-turn") sun[across[1]] = kind === "mirror-flip" ? 0.4 : 0.2;
    // Copies of the domain whose middle is this far away (m) have a simpler floor.
    const farFrom = 24 + L;
    const detail = (make: (far: boolean) => Prop[]): Prop[] => [
      ...make(false).map((p) => ({ ...p, range: { from: 0, to: farFrom } })),
      ...make(true).map((p) => ({ ...p, range: { from: farFrom, to: Infinity } })),
    ];
    return {
      surface,
      unit: 1,
      copies: (sight) =>
        cover.inSight({ ...sight, distance: reach }, content).map((m) => ({ m, brightness: 1 })),
      props: [
        ...detail((far) => [
          once(trays(chart, height, all, far), colour, MATERIAL_LIT),
          once(letter(chart, height, all, L, back, far), LETTER_COLOUR, MATERIAL_LIT),
        ]),
        ...(terrain
          ? []
          : TILE_COLOURS.map((c, parity) => once(tiles(chart, all, parity), c, MATERIAL_LIT))),
        ...(k.edges
          ? detail((far) =>
              (["x", "z", "up"] as const).map((way) =>
                once(edge(chart, height, L, way, far), EDGE_COLOURS[way], MATERIAL_EMISSIVE),
              ),
            )
          : []),
        ...scattered.props,
      ],
      planted: scattered.planted,
      terrain,
      shadows: scattered.shadows,
      lamp: { position: sun, colour: [0.6, 0.58, 0.52] },
      maxDistance: reach + 2 * L,
      dimming: -Math.log(0.95) * cover.wallsPerUnit,
      endDistance: reach,
      wrapHeight: L / 2,
      coords,
      size: L,
      diagramTitle: MAP_TITLES[kind],
      drawMap: (ctx, toScreen) =>
        drawPolygon(ctx, all, colour, L, kind === "mirror-flip", toScreen),
      start,
      // The floor above is what tells these universes apart, so have it in view.
      startPitch: 0.12,
    };
  }
}
