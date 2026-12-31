/**
 * Places that both a starting view and a tour show, as poses of a link (see `at` in views.ts). The
 * flights through the wormhole have a file of their own, wormhole/flights.ts.
 */

/** The S³ world: your own back straight ahead. */
export const BACK_OF_HEAD = "p1_0_0_0_1_0.7_-0.7_0_0_0.1";

/** The endless floor: below the turned floor of the half-turn space. */
export const TURNED_FLOORS = "p1_0_1_0_0_0_0_0_1_0_0_-1_0_0_4_4_0_1_0_-0.35";

/** Black hole: level with the disc. */
export const DISC_EDGE_ON =
  "p1_0_-26_0_1.8_-0.960865_-0.0796742_0_0.00551591_0_-1_0_0.0690655_0_0.997612_-0.997612_0_0.0690655_0";

/** Black hole: beside the jets, at a spin of 0.94. */
export const JETS =
  "p1_0_42.8069_0_13.9058_-0.977526_0.0432297_-0.000903021_0.0140493_0_1_-0_-0.308956_0_0.951076_0.951076_0_0.308956_0";

/** Black hole: 3,000 M out, at a spin of 0.94. */
export const JET_FAR =
  "p1_0_2598.08_0_1500_-0.999667_0.000577543_0_0.000333445_-0.453154_0.422618_0.784886_-0.211309_-0.906308_0.365998_0.866025_0_0.5_0";

/** Black hole without spin: 2.3 M from its centre, looking away from it. */
export const PORTHOLE =
  "p1_0_-1.7619_0_1.47841_-0.361158_-1.84442_0_1.54765_0_1_0_0.642788_0_0.766044_0.766044_0_-0.642788_0";

/** Two black holes: one right behind the other. */
export const PAIR_RING = "p1_-15_-0.4_0.3_0_0_0_0_0_1_-0.999445_-0.0266519_0.0199889";

/** Two black holes 3 M apart: in the gap. */
export const PAIR_GAP = "p1_0_-0.6_0.1_0_0_0_0_0_1_0.287348_-0.957826_0";

/** The city: before a red traffic light. */
export const RED_LIGHT = "p1_33_1.65_50_0.2_0.1_0_9";

/** The city: down a street. */
export const CITY_STREET = "p1_32_1.65_25_0_0.06_0_9";

/** The city: beside the road, where the cars pass. */
export const CITY_CARS = "p1_38_1.65_16_-0.9_0_0_5";

/** Warp drive, outside: from above, as a bubble faster than light comes into sight. */
export const WARP_TWICE = "p1_-14_-9_8_-0.3136_0.6273_0.7128_0.3188_-0.6376_0.7013_0";

/** Merging holes: from above, 20 units of time (98 s) before the merger. */
export const WAVE_ABOVE = "p1_0_0_0.5_0_1_0_0_0_1_-20";

/** Gödel's universe: straight up along a column of lanterns. */
export const GODEL_LANTERNS = "p1_-3_-2.5_1.686_0_1_0_0_0_-1_-44_10";

/** Gödel's universe: towards an Earth that stands still at 0.93 of the edge of sight. */
export const GODEL_EARTH = "p1_0_0_1.686_-0.12_0.09_0.98_0.8_-0.58_0.15_-44_0";
