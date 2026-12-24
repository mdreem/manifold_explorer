import type { About } from "../../shell/controls";
import { EZ_TREE, ROCKETBOX } from "../../shell/credits";
import { baseFrame, flatFloor } from "../../ground/frame-ground";
import { Cover } from "../closed/cover";
import { copies as quotientCopies, buildQuotient, wrap } from "../closed/quotients";
import { bumpsOf } from "../../ground/meadow";
import { latticeWaves } from "../../ground/relief";
import { Terrain, flatChart } from "../../ground/terrain";
import { column } from "../../math/mat4";
import { type Vec4, vec4 } from "../../math/vec4";
import { MeshBuilder, type MeshData } from "../../render/curved/mesh-data";
import type { KnobDef, KnobValues } from "../../shell/case";
import { MATERIAL_LIT } from "../s3-flight/scenes";
import { scatterProps } from "./props";
import { GroundWalkCase, type WorldSetup, walkKnobs } from "./walk-case";

/** Floor tiles of the square [−L/2, L/2]² (local y = 0), every other one, with small gaps. */
function tiles(L: number, parity: number): MeshData {
  const n = Math.max(2, 2 * Math.round(L / 4));
  const t = L / n;
  const gap = 0.06;
  const b = new MeshBuilder();
  const up = vec4(0, 1, 0, 0);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      if ((i + j) % 2 !== parity) continue;
      const x0 = -L / 2 + i * t + gap,
        x1 = -L / 2 + (i + 1) * t - gap;
      const z0 = -L / 2 + j * t + gap,
        z1 = -L / 2 + (j + 1) * t - gap;
      const a = b.vertex(vec4(x0, 0, z0, 1), up);
      const c = b.vertex(vec4(x1, 0, z0, 1), up);
      const d = b.vertex(vec4(x1, 0, z1, 1), up);
      const e = b.vertex(vec4(x0, 0, z1, 1), up);
      b.triangle(a, c, d);
      b.triangle(a, d, e);
    }
  return b.build();
}

const KINDS = { "three-torus": 2, "half-turn": 2, "mirror-flip": 1 } as const;

/**
 * Walking on the floor of a closed flat universe. The floor is perpendicular to the axis the
 * gluings twist about, so "down" survives every crossing. Overhead you see the floor of the
 * next copy from below: bare soil, or tiles with gaps through which you see further up. In the half-turn space the copies overhead are turned round, and with
 * the mirror flip the floor is a Klein bottle: walk far enough and you come back mirrored.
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
      max: 4,
      step: 0.1,
      default: 2.6,
    },
    ...walkKnobs({ fog: 0.01, fogColor: "#bcd3ea", crowd: 8 }),
  ];
  // The floor is flat and seen from below, so nothing may hang out of it.
  protected override readonly footing = 0.02;
  readonly about: About = {
    title: "3-torus floor: walking in a closed flat universe",
    summary:
      "The floor is part of a finite flat universe whose opposite walls are glued together. Walk off one edge and you come back at the other; overhead you see the floor of the next copy from below. In the half-turn space the copies above are turned round, and with the mirror flip the floor is a Klein bottle.",
    tryThis: [
      "Look up to see the next copy's floor from below.",
      "Pick the mirror flip and walk until you come back mirrored.",
      "Set gravity to 0, jump, and float up into the copy above.",
      "Press F to take off and fly up through the ceiling into the next copy.",
    ],
    credits: [ROCKETBOX, EZ_TREE],
  };

  protected setupKey(k: KnobValues): string {
    return ["space", "size", "reach", "ground", "bumps"].map((x) => k[x]).join("|");
  }

  protected setup(k: KnobValues): WorldSetup {
    const kind =
      (k.space as keyof typeof KINDS) in KINDS ? (k.space as keyof typeof KINDS) : "three-torus";
    const up = KINDS[kind];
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
    const chart = flatChart({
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
    const scattered = scatterProps(surface, floor, 1, L * L, 5, (houses) =>
      bumps === undefined ? undefined : new Terrain(chart, bumps, houses),
    );
    const sun = vec4(0, 0, 0, 0);
    sun[up] = 1;
    // The gluings must leave the sun where it is, or it would jump when you cross a wall: the
    // half turn allows only straight up, the mirror nothing along x.
    if (kind === "three-torus") sun[across[0]] = 0.35;
    if (kind !== "half-turn") sun[across[1]] = kind === "mirror-flip" ? 0.4 : 0.2;
    return {
      surface,
      unit: 1,
      copies: (sight) =>
        cover.inSight({ ...sight, distance: reach }, content).map((m) => ({ m, brightness: 1 })),
      props: [
        ...(scattered.terrain
          ? []
          : [
              [0.36, 0.52, 0.34],
              [0.3, 0.44, 0.29],
            ].map((colour, i) => ({
              mesh: tiles(L, i),
              models: [floor],
              colours: [colour],
              material: MATERIAL_LIT,
            }))),
        ...scattered.props,
      ],
      planted: scattered.planted,
      terrain: scattered.terrain,
      shadows: scattered.shadows,
      lamp: { position: sun, colour: [0.6, 0.58, 0.52] },
      maxDistance: reach + 2 * L,
      dimming: -Math.log(0.9) * cover.wallsPerUnit,
      endDistance: reach,
      wrapHeight: L / 2,
      coords,
      size: L,
      diagramTitle: "The floor from above (one domain)",
      start: floor,
    };
  }
}
