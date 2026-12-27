/** What is there round the centre, as the knobs say: spin, discs, jets, and how bright the gas really is. */
import { type Flow, TYPICAL_FLOW, flowBrightening, flowShine, flowTable } from "../../bh/flow";
import { JET_ALPHA } from "../../bh/jet";
import type { BhKnobs } from "./knobs";

/** The spin of the centre (M). A star has none. */
export const spinOf = (k: BhKnobs): number => (k.body === "star" ? 0 : k.spin);

/** Only a spinning hole has jets. */
export const jetsOn = (k: BhKnobs): boolean => k.jets && spinOf(k) > 0;

/** The thick flow's gas, as the knobs (in percent) set it. */
export const flowOf = (k: BhKnobs): Flow => ({
  infall: k.flowInfall / 100,
  height: k.flowHeight / 100,
  feeding: 10 ** k.flowFeeding,
});
/** What the thick flow's knobs lead to, worked out anew only when they change. */
interface Gas {
  key: string;
  table: Float32Array<ArrayBuffer>;
  brighter: number;
  suns: number;
}
let known: Gas | undefined;
function gas(k: BhKnobs): Gas {
  const key = [spinOf(k), k.flowT, k.flowInfall, k.flowHeight, k.flowFeeding].join("|");
  if (known?.key !== key) {
    const [a, temperature, flow] = [spinOf(k), k.flowT * 1e9, flowOf(k)];
    const { suns } = flowShine(a, temperature, flow);
    const table = flowTable(a, temperature, flow);
    known = { key, table, brighter: flowBrightening(a, temperature, flow), suns };
  }
  return known;
}

/** Its gas for the shader: the same array until the knobs change. */
export const flowGas = (k: BhKnobs): Float32Array<ArrayBuffer> => gas(k).table;
/** How bright it really is: against the typical feeding, and against the Sun's surface. */
export const flowBrightness = (k: BhKnobs): { brighter: number; suns: number } => gas(k);

/**
 * How much brighter faster feeding makes the jets next to the gas, for which the picture is exposed.
 * Their electrons' number grows as B² ∝ Ṁ, and each one's light as B^(1 + α).
 */
export function jetsAgainstFlow(k: BhKnobs): number {
  if (!flowOn(k)) return 1;
  const flow = flowOf(k);
  const more = flow.feeding / TYPICAL_FLOW.feeding;
  return more ** (1 + (1 + JET_ALPHA) / 2) / flowBrightness(k).brighter;
}

/** The thick flow is worked out for a hole only; a star keeps the thin disc. */
export const flowOn = (k: BhKnobs): boolean =>
  k.disc && k.discKind === "thick" && k.body !== "star";
export const thinDiscOn = (k: BhKnobs): boolean => k.disc && !flowOn(k);
export const streaksOn = (k: BhKnobs): boolean => thinDiscOn(k) && k.discStreaks;
