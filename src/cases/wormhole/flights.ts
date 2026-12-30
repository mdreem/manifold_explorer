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

/*
 * With a throat of half-length 5, as for CORKSCREW. Inside it r does not change, so space there is a
 * row of equal spheres (S² × R), and light and ship wind round it as on a cylinder.
 */

/**
 * At 0.5 c, aimed at b = 0.036: hardly beside the middle. Half way the planet is exactly in line, and what
 * the slant adds up to by the end (26°) takes the ship past it.
 */
export const PLANET_AS_RINGS =
  "p1_9_0.99348_-0.011223_0.11343_0.017124_0.99949_0.027128_-0.11368_-0.02501_0.9932_0.99337_-0.020092_0.1132_0_0_-0.57735";
/** At 0.8 c, aimed at b = 0.93: more than four times round. */
export const FOUR_TIMES_ROUND = "p1_9_1_0_0_0.22919_0.97338_0_0_0_1_0.97338_-0.22919_0_0_0_-1.3333";
/** At 0.6 c, aimed at b = 0.8, with the camera turned so that the far end stays in the middle. */
export const EYES_ON_THE_EXIT =
  "p1_7_1_0_0_-0.12834_0.99173_0_0_0_1_0.99173_0.12834_0_0.35291_0_-0.66178";
/** At 0.97 c through the middle, and on past the planet. */
export const BOTH_AHEAD =
  "p1_9_0.91733_0.39271_0.065489_-0.39355_0.9193_0_-0.060204_-0.025773_0.99785_0.91733_0.39271_0.065489_0_0_-3.99";
