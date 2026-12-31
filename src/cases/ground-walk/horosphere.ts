import { MATERIAL_GRID } from "../../render/curved/instances";
import { horosphere, horosphereCopies } from "../../ground/frame-ground";
import { identity, multiply } from "../../math/mat4";
import { bumpsOf } from "../../ground/knobs";
import { latticeWaves } from "../../ground/relief";
import { Terrain, flatChart } from "../../ground/terrain";
import { type Vec4, combine, scale, vec4 } from "../../math/vec4";
import { MeshBuilder, type MeshData } from "../../render/curved/mesh-data";
import type { KnobDef } from "../../shell/case";
import { type KnobsOf, defaultsOf } from "../../shell/knobs";
import { walkKnobs } from "./knobs";
import { scatterProps } from "./props";
import type { GroundWorld, WorldSetup } from "./world";

/** The point with flat coordinates (x, z) on the horosphere through e_w centred at ξ. */
function horospherePoint(xi: Vec4, x: number, z: number): Vec4 {
  const v2 = x * x + z * z;
  return vec4(x + 0.5 * v2 * xi[0], 0.5 * v2 * xi[1], z + 0.5 * v2 * xi[2], 1 + 0.5 * v2 * xi[3]);
}

/** Up at a point q of that horosphere: towards ξ inside the horoball, away from it outside. */
const horosphereUp =
  (xi: Vec4) =>
  (q: Vec4): Vec4 =>
    combine(xi, xi[1], q, -xi[1]);

/**
 * The square [−L/2, L/2]² of the horosphere centred at ξ, as a mesh: each vertex is
 * T_v e_w = e_w + v + ½|v|²ξ with the normal pointing up, grid lines every 2 m.
 */
function horospherePatch(xi: Vec4, L: number, R: number, n = 64): MeshData {
  const b = new MeshBuilder();
  const up = horosphereUp(xi);
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= n; j++) {
      const x = L * (i / n - 0.5),
        z = L * (j / n - 0.5);
      const q = horospherePoint(xi, x, z);
      b.vertex(q, up(q), (x * R) / 96, (z * R) / 96);
    }
  b.grid(0, n, n);
  return b.build();
}

/**
 * The sun straight overhead everywhere. Inside, it is a lamp at ξ. Outside, up is away from ξ, so
 * its rays run the other way along the same geodesics and meet at ξ: that is the vector −ξ. Rays
 * and areas are the same both ways, so the ground is equally bright.
 */
const noon = (xi: Vec4, side: HorosphereKnobs["side"]): Vec4 =>
  side === "inside" ? xi : scale(xi, -1);

const HOROSPHERE_KNOBS = [
  {
    kind: "select",
    key: "side",
    hint: "Inside: the horoball is above and around you, and the ground rises like a bowl. Outside: it is below you, and the ground falls away like a planet.",
    primary: true,
    label: "Stand",
    options: {
      "Inside the horoball (bowl)": "inside",
      "Outside the horoball (planet)": "outside",
    },
    default: "inside",
    presets: { inside: { fog: 0.012 }, outside: { fog: 0.004 } },
  },
  {
    kind: "number",
    key: "R",
    basic: true,
    hint: "Curvature radius of hyperbolic space. Smaller bends the ground more.",
    label: "Curvature radius R (m)",
    min: 2,
    max: 60,
    step: 0.5,
    default: 10,
  },
  {
    kind: "number",
    key: "size",
    basic: true,
    hint: "Side of the square cell that repeats. Walk this far and you meet the same trees.",
    label: "Lattice cell (m)",
    min: 10,
    max: 120,
    step: 1,
    default: 36,
  },
  {
    kind: "number",
    key: "reach",
    hint: "How many rings of repeated cells are drawn around you.",
    label: "Copies drawn (rings)",
    min: 0,
    max: 6,
    step: 1,
    default: 3,
  },
  ...walkKnobs({ fog: 0.012, fogColor: "#a9c9e6", crowd: 20 }),
] as const satisfies readonly KnobDef[];

type HorosphereKnobs = KnobsOf<typeof HOROSPHERE_KNOBS>;

function setup(k: HorosphereKnobs): WorldSetup {
  const R = k.R;
  const L = k.size / R;
  const n = Math.round(k.reach);
  const surface = horosphere({ side: k.side, size: L });
  const gs = horosphereCopies(surface.xi, L, n);
  const copies = gs.map((g, i) => {
    const a = Math.floor(i / (2 * n + 1)) - n,
      c = (i % (2 * n + 1)) - n;
    return { g, brightness: Math.pow(0.9, Math.abs(a) + Math.abs(c)) };
  });
  copies.sort((a, b) => b.brightness - a.brightness);
  const bumps = bumpsOf(k);
  const coords = (p: Vec4): [number, number] => {
    const D = p[3] - surface.xi[1] * p[1];
    return [p[0] / D, p[2] / D];
  };
  const chart = flatChart({
    space: surface.space,
    unit: R,
    size: L * R,
    coords,
    point: (x, z) => horospherePoint(surface.xi, x, z),
    up: horosphereUp(surface.xi),
    // The derivative of the point: the parabolics move along the horosphere at unit speed.
    along: (x, z, dx, dz) => combine(vec4(dx, 0, dz, 0), 1, surface.xi, x * dx + z * dz),
    images: (p) => surface.images(p),
    waves: (band, count, rnd) => latticeWaves(L * R, band, count, rnd),
  });
  const scattered = scatterProps(surface, identity(), R, (L * R) ** 2, 8, (houses) =>
    bumps === undefined ? undefined : new Terrain(chart, bumps, houses),
  );
  const far = 2 * Math.asinh(0.75 * (n + 1) * L) + 2;
  return {
    surface,
    unit: R,
    copies: ({ view }) => copies.map((c) => ({ m: multiply(view, c.g), brightness: c.brightness })),
    props: [
      ...(scattered.terrain
        ? []
        : [
            {
              mesh: horospherePatch(surface.xi, L, R),
              models: [identity()],
              colours: [[0.33, 0.55, 0.3]],
              material: MATERIAL_GRID,
            },
          ]),
      ...scattered.props,
    ],
    planted: scattered.planted,
    terrain: scattered.terrain,
    shadows: scattered.shadows,
    lamp: { position: noon(surface.xi, k.side), colour: [0.75, 0.7, 0.6] },
    maxDistance: far,
    wrapHeight: Infinity,
    coords,
    size: L,
    diagramTitle: "The cusp torus from above (flat coordinates)",
    start: identity(),
  };
}

/**
 * Walking on a horosphere in H³: a surface whose own geometry is flat, though H³ curves it.
 * Inside the horoball the ground rises all round like a bowl that never closes; outside it
 * falls away like a planet that never ends. A lattice of parabolic isometries closes it into a
 * torus (the cusp of a hyperbolic manifold): the crowd and the trees repeat.
 */
export const HOROSPHERE: GroundWorld<HorosphereKnobs> = {
  knobs: HOROSPHERE_KNOBS,
  defaults: defaultsOf(HOROSPHERE_KNOBS),
  curvature: -1,
  shapedBy: ["side", "R", "size", "reach", "ground", "bumps"],
  setup,
};
