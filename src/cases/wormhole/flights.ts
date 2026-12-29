/**
 * Where the ready-made flights through the wormhole begin, as poses of a link: place, axes and γv.
 * The engine is off in all of them, so the start decides the whole flight. The starting views and
 * the tour share them, and flights.test.ts flies each one.
 *
 * What matters is how far beside the centre of the throat a flight is aimed: b = r·sin α, in throat
 * radii. The way does not depend on the speed, because nothing pulls on the ship.
 */

/** At 0.9 c straight through the middle, and on past the planet. */
export const PAST_THE_PLANET =
  "p1_8_0.91733_0.39271_0.065489_-0.39355_0.9193_0_-0.060204_-0.025773_0.99785_0.91733_0.39271_0.065489_0_0_-2.0647";
/** At 0.6 c, aimed at b = 1.01: round the throat, and back home. */
export const FLUNG_BACK = "p1_6_1_0_0_0.1849_0.98276_0_0_0_1_0.98276_-0.1849_0_0_0_-0.75";
/** The same, but aimed at b = 0.95, 0.6° further in: round the throat, and through. */
export const JUST_THROUGH = "p1_6_1_0_0_0.17391_0.98476_0_0_0_1_0.98476_-0.17391_0_0_0_-0.75";
/** At 0.6 c into a throat of half-length 5, aimed at b = 0.6: round and round on the way through. */
export const CORKSCREW = "p1_9_1_0_0_0.14787_0.98901_0_0_0_1_0.98901_-0.14787_0_0_0_-0.75";
/** At 0.2 c through the middle, backwards. */
export const LOOKING_BACK =
  "p1_1.8_0.91733_0.39271_0.065489_0.39355_-0.9193_0_-0.060204_-0.025773_0.99785_-0.91733_-0.39271_-0.065489_0_0_0.20412";
