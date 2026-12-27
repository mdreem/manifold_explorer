import type { Case } from "../../shell/case";
import type { About } from "../../shell/controls";
import { splitWorld } from "../../shell/split-world";
import { CURVATURE_KNOBS } from "./knobs";
import { CurvatureSim } from "./sim";
import { CurvatureView } from "./view";

const about: About = {
  title: "Curvature dial: one grid in H³, E³ and S³",
  summary:
    "The same grid of balls, every one placed at the same distance and direction from the gold centre ball, in a space whose curvature you choose. In flat space it is a cube of cubes. Turn the dial up and space becomes a 3-sphere: the grid bunches together and light from far balls bends round to reach you from all sides. Turn it down and space becomes hyperbolic: the same grid spreads out and the rods between neighbours stretch.",
  tryThis: [
    "Drag κ slowly from −1 to 1 and watch the edge of the grid.",
    "Switch the view to side by side and fly: the same moves in all three spaces.",
    "In S³, look away from the centre: you still see it, from the far side.",
    "In S³, fly straight on: you pass the point opposite the centre and come back.",
  ],
};

/**
 * One dial from hyperbolic through flat to spherical space, over the same grid of balls and
 * rods. Side by side, the same flight in all three.
 */
export const curvatureDial = (): Case =>
  splitWorld({
    knobs: CURVATURE_KNOBS,
    about,
    sim: new CurvatureSim(),
    view: new CurvatureView(),
  });
