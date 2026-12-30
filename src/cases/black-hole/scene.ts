import { blackbodyRgb, powerLawRgb } from "../../bh/blackbody";
import { JET_ALPHA, JET_REACH, JET_ROWS, jetGrid } from "../../bh/jet";
import { FLOW_END, flowGrid, flowRows } from "../../bh/flow";
import { horizon, isco, lower, metric } from "../../bh/kerr";
import { KNOT_COUNT, KNOT_WIDTH } from "../../bh/knots";
import { discHeat, iscoConstants } from "../../bh/plunge";
import { STREAK_REPEAT, carried, streakExcess } from "../../bh/streaks";
import type { BhKnobs } from "./knobs";
import { flowGas, flowOn, jetsAgainstFlow, jetsOn, spinOf, streaksOn, thinDiscOn } from "./parts";
import type { BhSim } from "./sim";

/** The shader's numbers for what the sky shows. */
const SKIES = { stars: 0, grid: 1, real: 2 } as const satisfies Record<BhKnobs["sky"], number>;

/** Rows of the thin disc's table. */
export const DISC_SAMPLES = 256;
/** Numbers in the shader's uniforms. */
export const UNIFORMS = 76;
/** Colour temperature of the average star (K). */
const STARLIGHT = 6500;

/** Half the thickness of the jets' glowing sheath, as a share of their radius there. */
const JET_WIDTH = 0.05;
/** How strongly electrons keep to the field's direction when they do: 1 not at all, 0 fully. */
const ALONG_FIELD = 0.01;

/**
 * What the light across the field has to be multiplied by so that there are as many electrons when they
 * keep to the field's direction as when they are evenly spread (they then give off less in all): 1 / mean of [1 + (η − 1) μ²]^(−½−α).
 */
function anisotropyScale(eta: number): number {
  const n = 2000;
  let sum = 0;
  for (let i = 0; i < n; i++)
    sum += Math.pow(1 + (eta - 1) * ((i + 0.5) / n) ** 2, -0.5 - JET_ALPHA) / n;
  return 1 / sum;
}

function luminance(c: readonly number[]): number {
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

/** Where the jets' light has faded for good, against how far out they shine. */
const JET_FADED = 3.4;

/** How far in the falling gas is drawn (M): between the two horizons of any hole. */
const PLUNGE_END = 1;

/**
 * Inner and outer radius of the thin disc (M). Gas falls from the ISCO into the hole, or onto the
 * star. A disc that ends further out has nothing inside.
 */
export function discRadii(k: BhKnobs): [number, number] {
  const inner = k.discIn > 1 ? isco(spinOf(k)) * k.discIn : PLUNGE_END;
  const rin = k.body === "star" ? Math.max(inner, k.starRadius + 0.01) : inner;
  return [rin, Math.max(rin + 0.5, k.discOut)];
}

/** The radii of the thin disc's table: from its inner to its outer edge, evenly in ln r. */
function discGrid(k: BhKnobs): number[] {
  const [rin, rout] = discRadii(k);
  return Array.from(
    { length: DISC_SAMPLES },
    (_, i) => rin * Math.pow(rout / rin, i / (DISC_SAMPLES - 1)),
  );
}

/**
 * Temperatures (K) of the disc at these radii: T ∝ F^¼ with the
 * flux of a steady disc, and the falling gas below the ISCO. Scaled so that the peak of a disc that
 * reaches in to the ISCO is the knob's value.
 */
export function discTemperatures(k: BhKnobs): Float32Array<ArrayBuffer> {
  const a = spinOf(k);
  const edge = isco(a);
  const pull = k.discPull / 100;
  let peak = 0;
  for (let r = edge; r < edge * 6; r += 0.01) peak = Math.max(peak, discHeat(a, r, pull));
  return Float32Array.from(discGrid(k), (r) => (k.discT * discHeat(a, r, pull)) / peak);
}

/** The thin disc for the shader (`disc_table` in src/bh/wgsl/kerr.wgsl). */
export function discTable(k: BhKnobs): Float32Array<ArrayBuffer> {
  const t = discTemperatures(k);
  const pattern = carried(spinOf(k), discGrid(k));
  return Float32Array.from(
    pattern.flatMap(({ r, time, angle }, i) => [t[i], time, angle, Math.log(r)]),
  );
}

/** By how much streaks that change ln T this strongly lower its mean, worked out anew only when they change. */
let lowering = { change: 0, by: 0 };
function lowered(change: number): number {
  if (lowering.change !== change) lowering = { change, by: streakExcess(4 * change) / 4 };
  return lowering.by;
}

/** How many clumps fit side by side round the disc, for the knob's size in percent of the radius. */
export const clumpsAround = (k: BhKnobs): number =>
  Math.round((2 * Math.PI) / (k.discStreakSize / 100));

/**
 * The most energy that light can have for the camera against what it has far away: 1 / p_t, with p_t the
 * least for any direction. In the ergosphere there is no limit.
 */
function bluest(sim: BhSim): number {
  const [x, y, z] = sim.state.slice(1, 4);
  const g = metric(spinOf(sim.k), x, y, z);
  const [e0, ...axes] = sim.cameraFrame().map((e) => lower(g, e)[0]);
  const least = -e0 - Math.hypot(...axes);
  return least > 0 ? 1 / least : Infinity;
}

/** Writes the shader's uniforms (`Uniforms` in src/bh/wgsl/kerr.wgsl) for a picture this large. */
export function writeUniforms(d: Float32Array, sim: BhSim, width: number, height: number): void {
  const { k, state } = sim;
  const a = spinOf(k);
  const [x, y, z] = state.slice(1, 4);
  const [rin, rout] = discRadii(k);
  const fy = 1 / Math.tan((k.fov * Math.PI) / 360);
  d.set([x, y, z, a], 0);
  sim.cameraFrame().forEach((e, i) => d.set(e, 4 + 4 * i));
  d.set([(fy * height) / width, fy, 2 / (fy * height), 0], 20);
  d.set([rin, rout, thinDiscOn(k) ? (k.discLimb ? 2 : 1) : 0, DISC_SAMPLES], 24);
  d.set([horizon(a), k.body === "star" ? k.starRadius : 0, STARLIGHT, k.exposure], 28);
  // Rays heading out past the escape radius keep their direction to well under a pixel, and the
  // disc and all that glows are behind them.
  const reach = jetsOn(k) ? Number(k.jetReach) : JET_REACH;
  const gas = [
    thinDiscOn(k) ? 1.02 * rout : 0,
    flowOn(k) ? FLOW_END : 0,
    jetsOn(k) ? JET_FADED * reach : 0,
  ];
  const escape = Math.max(60, 1.5 * Math.hypot(x, y, z), ...gas);
  d.set([k.steps, k.stepScale, escape, SKIES[k.sky]], 32);
  const discGain = k.discGain / luminance(blackbodyRgb(k.discT));
  d.set([k.shift ? 1 : 0, discGain, 0.8 / luminance(blackbodyRgb(STARLIGHT)), 1], 36);
  d.set(sim.frame()[0], 40);
  d.set([k.bending ? 1 : 0, k.beaming ? 1 : 0], 44);
  const { energy, spin } = iscoConstants(a);
  d.set([isco(a), energy, spin], 60);
  const [first, density] = flowGrid(a);
  const rows = flowOn(k) ? flowRows(flowGas(k), bluest(sim)) : 0;
  d.set([k.flowGain, first, density, rows], 64);
  d[59] = Math.exp(-first - rows / density);
  if (streaksOn(k)) {
    const change = Math.LN10 * k.discStreakContrast;
    d.set([sim.time % STREAK_REPEAT, change, clumpsAround(k), lowered(change)], 72);
  }
  // Glowing gas is followed out to where it has faded.
  d[58] = 2.25 / reach;
  if (!jetsOn(k)) return;
  const eta = k.jetElectrons === "along" ? ALONG_FIELD : 1;
  const gain = jetsAgainstFlow(k) * k.jetGain * 10 ** k.jetExposure * anisotropyScale(eta);
  d.set([...powerLawRgb(JET_ALPHA).map((c) => c * gain), JET_ROWS], 48);
  d.set([JET_WIDTH, JET_ALPHA, eta], 52);
  d.set(jetGrid(a, reach), 56);
  // The clock starts again with the pattern, so that it stays small.
  d[23] = sim.time % (KNOT_COUNT * k.jetKnotEvery);
  d.set([k.jetKnots - 1, k.jetKnotEvery, k.jetKnotLength / 2, KNOT_WIDTH], 68);
}
