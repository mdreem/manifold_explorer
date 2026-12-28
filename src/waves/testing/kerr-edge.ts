import { FINAL_SPIN } from "../merger";

/**
 * L/E over M of the light that can just circle a Kerr hole in its equator, with its spin (1) or
 * against it (−1): Bardeen, Press & Teukolsky 1972. Seen from the equator far away this is how far the
 * shadow's edge is from the middle.
 */
export function criticalImpact(way: 1 | -1): number {
  const a = way * FINAL_SPIN;
  const r = 2 * (1 + Math.cos((2 / 3) * Math.acos(-a)));
  return 3 * Math.sqrt(r) - a;
}
