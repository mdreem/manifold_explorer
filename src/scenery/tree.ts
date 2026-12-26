import { seeded } from "../ground/ground";
import { type LayerName, layer } from "./layers";
import {
  type P3,
  type TexturedMeshData,
  TexturedMeshBuilder,
  add,
  cross,
  dot,
  mix,
  norm,
  unit,
} from "../render/curved/textured-mesh";

/**
 * Trees grown by a program, in three steps:
 * 1. a skeleton. Broad-leaved trees grow by space colonization (Runions, Lane and
 *    Prusinkiewicz 2007): points scattered through the crown pull the nearest twig towards
 *    them and vanish once reached, so branches fill the free space without crowding.
 *    Conifers follow a rule instead: one straight stem with whorls of branches.
 * 2. thickness, from the tips down, by the pipe model: rᵉ = Σ (children's r)ᵉ.
 * 3. a mesh: a tube along every branch, and small cards with a photographed twig on the thin
 *    ones. Far trees get only the thick branches and fewer, larger cards.
 */

export interface TreeNode {
  readonly p: P3;
  /** Index of the node it grew from; −1 for the root. Parents come before children. */
  readonly parent: number;
}

/** An ellipsoidal crown, made of smaller lobes so that it is not a smooth egg. */
interface Crown {
  /** Heights of its bottom and top, and its largest radius (m). */
  readonly bottom: number;
  readonly top: number;
  readonly radius: number;
  /** Where between bottom (0) and top (1) it is widest. */
  readonly widest: number;
}

/**
 * Where on a leaf card (x across, y up from the twig, 0 … 1) its picture has leaves: the corners of
 * the smallest quadrangle, from scripts/scenery/leaf_outlines.py. The empty rest of a card would
 * cost as much time per pixel as the leaves.
 */
const LEAF_OUTLINES = {
  oakLeaves: [
    [0.249, 0.0],
    [0.806, 0.0],
    [0.867, 1.0],
    [0.134, 1.0],
  ], // 64% of the card
  ashLeaves: [
    [0.317, 0.0],
    [0.645, 0.0],
    [0.978, 1.0],
    [0.078, 1.0],
  ], // 61% of the card
  birchLeaves: [
    [0.604, 0.0],
    [0.929, 1.0],
    [0.279, 1.0],
    [0.192, 0.0],
  ], // 53% of the card
  spruceLeaves: [
    [0.176, 0.0],
    [0.981, 0.0],
    [0.781, 1.0],
    [0.015, 1.0],
  ], // 79% of the card
} as const satisfies Partial<Record<LayerName, unknown>>;

export interface Species {
  readonly crown: Crown;
  readonly leaves: keyof typeof LEAF_OUTLINES;
  readonly bark: LayerName;
  readonly conifer?: boolean;
  /** How far up the crown the main stem runs before it dissolves into branches (0–1). */
  readonly leader: number;
  /** Radius of the thinnest twigs (m) and exponent of the pipe model. */
  readonly tip: number;
  readonly exponent: number;
  /** Side of a leaf card (m), cards per leafy node, and how much they hang down. */
  readonly card: number;
  readonly cardsPerNode: number;
  readonly droop: number;
  /** Metres of bark per repeat of its picture. */
  readonly barkSize: number;
}

export const SPECIES = {
  oak: {
    crown: { bottom: 1.7, top: 6, radius: 2.4, widest: 0.42 },
    leaves: "oakLeaves",
    bark: "oakBark",
    leader: 0.25,
    tip: 0.009,
    exponent: 2.25,
    card: 0.66,
    cardsPerNode: 1.25,
    droop: 0.1,
    barkSize: 0.9,
  },
  ash: {
    crown: { bottom: 1.8, top: 6.8, radius: 1.8, widest: 0.45 },
    leaves: "ashLeaves",
    bark: "ashBark",
    leader: 0.5,
    tip: 0.008,
    exponent: 2.3,
    card: 0.74,
    cardsPerNode: 1.4,
    droop: 0.15,
    barkSize: 0.8,
  },
  birch: {
    crown: { bottom: 1.7, top: 7.2, radius: 1.35, widest: 0.36 },
    leaves: "birchLeaves",
    bark: "birchBark",
    leader: 0.9,
    tip: 0.006,
    exponent: 2.35,
    card: 0.6,
    cardsPerNode: 1.6,
    droop: 0.75,
    barkSize: 0.7,
  },
  spruce: {
    crown: { bottom: 0.7, top: 7.4, radius: 1.65, widest: 0 },
    leaves: "spruceLeaves",
    bark: "spruceBark",
    conifer: true,
    leader: 1,
    tip: 0.008,
    exponent: 2.4,
    card: 0.68,
    cardsPerNode: 0.85,
    droop: 0.25,
    barkSize: 0.6,
  },
} as const satisfies Record<string, Species>;

/** Radius of the crown's outline at height y, 0 outside it. */
export function crownRadius(c: Crown, y: number): number {
  const t = (y - c.bottom) / (c.top - c.bottom);
  if (t <= 0 || t >= 1) return 0;
  // Two quarter ellipses that meet where the crown is widest.
  const s = t < c.widest ? (c.widest - t) / c.widest : (t - c.widest) / (1 - c.widest);
  return c.radius * Math.sqrt(1 - s * s);
}

const STEP = 0.17;
const REACH = 1.1;
const KILL = 0.36;

function direction(rnd: () => number): P3 {
  const z = 2 * rnd() - 1;
  const a = 2 * Math.PI * rnd();
  const s = Math.sqrt(1 - z * z);
  return [s * Math.cos(a), z, s * Math.sin(a)];
}

/** Points for the branches to grow to: clusters just inside the crown's outline. */
function attractors(c: Crown, rnd: () => number): P3[] {
  const height = c.top - c.bottom;
  const lobes = Array.from({ length: 16 }, (_, i) => {
    // The golden angle spreads the lobes evenly round the crown.
    const y = c.bottom + height * (0.13 + (0.74 * (i + 0.5)) / 16);
    const a = i * 2.39996 + 0.5 * rnd();
    const r = crownRadius(c, y) * (0.55 + 0.12 * rnd());
    const size = 0.36 * c.radius + 0.07 * height;
    return { p: [r * Math.cos(a), y, r * Math.sin(a)] as P3, size: size * (0.8 + 0.4 * rnd()) };
  });
  const points: P3[] = [];
  for (const l of lobes)
    for (let k = 0; k < 70; k++) {
      const p = add(l.p, direction(rnd), l.size * Math.cbrt(rnd()));
      if (Math.hypot(p[0], p[2]) < crownRadius(c, p[1])) points.push(p);
    }
  return points;
}

function broadleafSkeleton(s: Species, rnd: () => number): TreeNode[] {
  const { crown } = s;
  const nodes: TreeNode[] = [{ p: [0, 0, 0], parent: -1 }];
  const height = crown.bottom + s.leader * (crown.top - crown.bottom);
  const lean = direction(rnd);
  for (let y = STEP; y < height; y += STEP) {
    const sway = 0.05 * Math.sin(1.7 * y + 6 * lean[1]) * Math.min(1, y);
    nodes.push({
      p: [0.05 * lean[0] * y + sway, y, 0.05 * lean[2] * y - sway * lean[0]],
      parent: nodes.length - 1,
    });
  }
  // Each point remembers its nearest node, so a step only compares it with the new nodes.
  let points = attractors(crown, rnd).map((p) => ({ p, near: -1, d: Infinity }));
  let compared = 0;
  for (let round = 0; round < 80 && points.length > 0; round++) {
    for (const a of points)
      for (let i = compared; i < nodes.length; i++) {
        const d = norm(add(a.p, nodes[i].p, -1));
        // Nothing sprouts from the bare trunk.
        if (d < a.d && nodes[i].p[1] > crown.bottom - 0.4) [a.near, a.d] = [i, d];
      }
    compared = nodes.length;
    points = points.filter((a) => a.d > KILL);
    const pull = new Map<number, P3>();
    // Until something is in reach, the nearest points pull all the same.
    const nearest = points.reduce((d, a) => Math.min(d, a.d), Infinity);
    for (const a of points)
      if (a.near >= 0 && a.d < Math.max(REACH, nearest + 0.1))
        pull.set(a.near, add(pull.get(a.near) ?? [0, 0, 0], unit(add(a.p, nodes[a.near].p, -1))));
    for (const [i, sum] of pull) {
      const from = nodes[i];
      const before = from.parent >= 0 ? unit(add(from.p, nodes[from.parent].p, -1)) : sum;
      let d = add(add(unit(sum), before, 0.35), direction(rnd), 0.22);
      d = unit(
        add(d, [0, 1, 0], 0.12 - 0.3 * s.droop * Math.min(1, Math.hypot(from.p[0], from.p[2]))),
      );
      nodes.push({ p: add(from.p, d, STEP), parent: i });
    }
  }
  return nodes;
}

function coniferSkeleton(s: Species, rnd: () => number): TreeNode[] {
  const { bottom, top, radius } = s.crown;
  const nodes: TreeNode[] = [{ p: [0, 0, 0], parent: -1 }];
  const grow = (from: number, d: P3, step: number): number => {
    nodes.push({ p: add(nodes[from].p, d, step), parent: from });
    return nodes.length - 1;
  };
  let stem = 0;
  let turn = 0;
  for (let y = 0; y < top - STEP; y += STEP) {
    stem = grow(stem, unit([0.02 * (rnd() - 0.5), 1, 0.02 * (rnd() - 0.5)]), STEP);
    const t = (y + STEP - bottom) / (top - bottom);
    if (t < 0 || t > 0.97) continue;
    const reach = radius * (1 - t) ** 0.85 * (t < 0.06 ? 0.75 : 1);
    const count = 3;
    turn += 2.39996;
    for (let k = 0; k < count; k++) {
      const a = turn + (2 * Math.PI * (k + 0.5 * rnd())) / count;
      const length = reach * (0.72 + 0.38 * rnd());
      let at = stem;
      // Old branches sag and turn up again at their tips; young ones near the top rise.
      const steps = Math.max(1, Math.round(length / (1.3 * STEP)));
      for (let i = 0; i < steps; i++) {
        const out = i / steps;
        const rise = 0.5 * t - 0.42 * (1 - t) + 0.5 * out * out;
        at = grow(at, unit([Math.cos(a), rise, Math.sin(a)]), length / steps);
        if (i > 0 && i < steps - 1 && i % 2 === 1)
          for (const side of [-0.95, 0.95])
            grow(
              at,
              unit([Math.cos(a + side), rise - 0.1, Math.sin(a + side)]),
              0.38 * (length - out * length) + 0.08,
            );
      }
    }
  }
  return nodes;
}

export function growSkeleton(s: Species, seed: number): TreeNode[] {
  const rnd = seeded(seed);
  return s.conifer ? coniferSkeleton(s, rnd) : broadleafSkeleton(s, rnd);
}

/** Radius of the branch at each node, by the pipe model. */
export function branchRadii(nodes: readonly TreeNode[], tip: number, exponent: number): number[] {
  const area = new Array<number>(nodes.length).fill(0);
  for (let i = nodes.length - 1; i >= 0; i--) {
    if (area[i] === 0) area[i] = tip ** exponent;
    if (nodes[i].parent >= 0) area[nodes[i].parent] += area[i];
  }
  return area.map((a) => a ** (1 / exponent));
}

/** Splits the tree into branches: at every fork the thickest child carries the branch on. */
function branches(nodes: readonly TreeNode[], radii: readonly number[]): number[][] {
  const heir = new Map<number, number>();
  nodes.forEach((n, i) => {
    const h = heir.get(n.parent);
    if (n.parent >= 0 && (h === undefined || radii[i] > radii[h])) heir.set(n.parent, i);
  });
  const out: number[][] = [];
  nodes.forEach((n, i) => {
    if (n.parent >= 0 && heir.get(n.parent) === i) return;
    // Start inside the parent branch, so the joint is closed.
    const line = n.parent >= 0 ? [n.parent, i] : [i];
    for (let k = heir.get(i); k !== undefined; k = heir.get(k)) line.push(k);
    out.push(line);
  });
  return out;
}

/** How much of a tree is drawn from far away. */
export interface TreeDetail {
  /** Apparent distance from which on it is used (m). */
  readonly from: number;
  /** Branches thinner than this at their base are left out (m). */
  readonly minRadius: number;
  readonly sides: number;
  /** Every how many nodes a ring. */
  readonly stride: number;
}

export const TREE_DETAIL: readonly TreeDetail[] = [
  { from: 0, minRadius: 0.011, sides: 9, stride: 2 },
  { from: 16, minRadius: 0.02, sides: 5, stride: 3 },
  { from: 36, minRadius: 0.04, sides: 4, stride: 6 },
  // The same, without the leaf cards that have no size left from here on (see leafShare).
  { from: 53, minRadius: 0.04, sides: 4, stride: 6 },
];

/** A card shrinks away while its rank is between the share drawn and this many times it. */
const PRUNE_MARGIN = 1.15;

/**
 * Share of a tree's leaf cards drawn at an apparent distance (m). It falls without a step, and
 * each card has a fixed rank, so the crown keeps its shape as you come nearer.
 */
export function leafShare(metres: number): number {
  return Math.max(0.12, Math.min(1, (9 / metres) ** 1.2));
}

export function treeMeshes(s: Species, seed: number): TexturedMeshData[] {
  const nodes = growSkeleton(s, seed);
  const radii = branchRadii(nodes, s.tip, s.exponent);
  const lines = branches(nodes, radii);
  return TREE_DETAIL.map((detail) => {
    const b = new TexturedMeshBuilder();
    for (const line of lines) tube(b, s, nodes, radii, line, detail);
    leaves(b, s, nodes, radii, PRUNE_MARGIN * leafShare(detail.from), seeded(seed + 1));
    return b.build();
  });
}

/** How open to the sky a point in the crown is, 0 deep inside … 1 at its outline. */
function openness(c: Crown, p: P3): number {
  const outline = Math.max(crownRadius(c, p[1]), 0.15 * c.radius);
  const out = Math.min(1, Math.hypot(p[0], p[2]) / outline);
  const up = Math.max(0, Math.min(1, (p[1] - c.bottom) / (c.top - c.bottom)));
  return Math.min(1, 0.65 * out * out + 0.5 * up);
}

function tube(
  b: TexturedMeshBuilder,
  s: Species,
  nodes: readonly TreeNode[],
  radii: readonly number[],
  line: readonly number[],
  detail: TreeDetail,
): void {
  const base = line.length > 1 ? radii[line[1]] : 0;
  const trunk = nodes[line[0]].parent < 0;
  if (base < detail.minRadius && !trunk) return;
  const sides = base > 0.045 ? detail.sides : Math.max(3, Math.ceil(detail.sides / 2));
  const around = Math.max(1, Math.round((2 * Math.PI * base) / s.barkSize));
  const picked = line.filter((_, k) => k % detail.stride === 0 || k === line.length - 1);
  let side: P3 = [1, 0, 0];
  let length = 0;
  let previous = -1;
  picked.forEach((node, k) => {
    const p = nodes[node].p;
    const from = nodes[picked[Math.max(0, k - 1)]].p;
    const to = nodes[picked[Math.min(picked.length - 1, k + 1)]].p;
    const t = unit(add(to, from, -1));
    // Carry the ring's direction along the branch, so the tube does not twist.
    side = add(side, t, -dot(side, t));
    if (norm(side) < 0.1) side = cross(t, Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1]);
    side = unit(side);
    const other = cross(t, side);
    if (k > 0) length += norm(add(p, from, -1));
    // A side branch begins inside its parent with its own thickness, not the parent's.
    let r = k === 0 && !trunk ? base : radii[node];
    if (trunk) r *= 1 + 0.7 * Math.exp(-p[1] / 0.22);
    const shade = p[1] < s.crown.bottom ? 0.95 : 0.55 + 0.4 * openness(s.crown, p);
    let first = -1;
    for (let j = 0; j <= sides; j++) {
      const a = (2 * Math.PI * j) / sides;
      const n = add(add([0, 0, 0], side, Math.cos(a)), other, Math.sin(a));
      // The trunk's foot spreads into roots.
      const root = trunk ? 1 + 0.22 * Math.exp(-p[1] / 0.18) * Math.sin(3 * a + 1) : 1;
      const i = b.vertex(add(p, n, r * root), n, (around * j) / sides, -length / s.barkSize, {
        layer: layer(s.bark),
        shade,
      });
      if (j === 0) first = i;
    }
    if (previous >= 0)
      for (let j = 0; j < sides; j++) {
        b.triangle(previous + j, first + j, previous + j + 1);
        b.triangle(previous + j + 1, first + j, first + j + 1);
      }
    previous = first;
  });
}

function leaves(
  b: TexturedMeshBuilder,
  s: Species,
  nodes: readonly TreeNode[],
  radii: readonly number[],
  /** Cards of a higher rank are left out: they have no size at this distance. */
  maxRank: number,
  rnd: () => number,
): void {
  const { crown } = s;
  const centre: P3 = [0, crown.bottom + 0.4 * (crown.top - crown.bottom), 0];
  let due = 0;
  nodes.forEach((node, i) => {
    if (node.parent < 0 || radii[i] > 2.6 * s.tip || node.p[1] < crown.bottom - 0.3) return;
    const along = unit(add(node.p, nodes[node.parent].p, -1));
    due += s.cardsPerNode;
    for (; due >= 1; due--) {
      const out = s.conifer ? unit([node.p[0], 0.25, node.p[2]]) : unit(add(node.p, centre, -1));
      let up = add(add(along, out, 0.5), direction(rnd), s.conifer ? 0.45 : 0.8);
      up = unit(add(unit(up), [0, -1, 0], s.droop));
      const turn = direction(rnd);
      const flat = unit(cross(up, Math.abs(dot(turn, up)) > 0.95 ? [1, 0, 0] : turn));
      const size = s.card * (0.75 + 0.5 * rnd());
      const p = mix(nodes[node.parent].p, node.p, rnd());
      const shade = Math.min(1, 0.58 + 0.45 * openness(crown, p)) * (0.88 + 0.12 * rnd());
      const card = (across: P3, rank: number): void => {
        if (rank > maxRank) return;
        // Lit as part of the crown's round surface, not as single flat cards.
        const face = cross(across, up);
        const facing = dot(face, out) < 0 ? add([0, 0, 0], face, -1) : face;
        const n = unit(add(add([0, 0, 0], out, 1), facing, 0.45));
        const surface = { layer: layer(s.leaves), shade, tint: 1 };
        const at = (x: number, y: number): number =>
          b.vertex(
            add(add(p, across, (x - 0.5) * size), up, (y - 0.04) * size),
            n,
            0.01 + 0.98 * x,
            0.99 - 0.98 * y,
            surface,
            { rank, root: p },
          );
        const [c0, c1, c2, c3] = LEAF_OUTLINES[s.leaves].map(([x, y]) => at(x, y));
        b.triangle(c0, c1, c2);
        b.triangle(c0, c2, c3);
      };
      // Every level draws the same random numbers, so its cards are the same ones.
      card(flat, rnd());
      card(cross(up, flat), rnd());
    }
  });
}
