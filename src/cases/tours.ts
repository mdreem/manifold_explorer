import type { Tour } from "../shell/case";
import { discsAndJets, intoABlackHole, roundABlackHole } from "./tours/black-hole";
import { streetNearLightSpeed } from "./tours/city";
import { everyFigureIsYou } from "./tours/closed";
import { threeSpaces } from "./tours/curvature";
import { ownPast } from "./tours/godel";
import { flatButCurved } from "./tours/horosphere";
import { roundANeutronStar } from "./tours/neutron-star";
import { lumpySpace } from "./tours/noise";
import { antipodalLamp, fillingS3, roundS3 } from "./tours/s3-flight";
import { bowlFlatPlanet } from "./tours/s3-world";
import { nilAndSol } from "./tours/thurston";
import { endlessFloor } from "./tours/torus-floor";
import { twinParadox, twinsNow } from "./tours/twins";
import { twoBlackHoles } from "./tours/two-black-holes";
import { pastLightSpeed } from "./tours/warp";
import { twoHolesMerge } from "./tours/waves";
import { fiveFlights, longThroat, throughTheWormhole } from "./tours/wormhole";

/**
 * Guided tours: each opens a world, then an autopilot flies or walks while captions explain
 * what is on screen. Any key, mouse move or touch hands the controls back.
 *
 * This is their order in the gallery, and "Next tour" follows it. The first one is where a new
 * viewer starts. The tours of each world are in a file of their own, in tours/.
 */
export const tours: readonly Tour[] = [
  roundS3,
  antipodalLamp,
  fillingS3,
  bowlFlatPlanet,
  threeSpaces,
  flatButCurved,
  everyFigureIsYou,
  endlessFloor,
  nilAndSol,
  streetNearLightSpeed,
  twinParadox,
  twinsNow,
  roundABlackHole,
  intoABlackHole,
  discsAndJets,
  twoBlackHoles,
  twoHolesMerge,
  roundANeutronStar,
  throughTheWormhole,
  fiveFlights,
  longThroat,
  pastLightSpeed,
  lumpySpace,
  ownPast,
];
