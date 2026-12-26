import type { Case } from "../../shell/case";
import type { About } from "../../shell/controls";
import { ROCKETBOX } from "../../shell/credits";
import { splitWorld } from "../../shell/split-world";
import { CLOSED_KNOBS } from "./knobs";
import { ClosedSim } from "./sim";
import { ClosedView } from "./view";

const about: About = {
  title: "Closed universes",
  summary:
    "Each space here is finite with no edge, made by gluing the faces of one cell. Fly through a wall and you come back in through the glued one. Light does the same, so the space looks like an endless lattice of copies, and every other figure you see is you.",
  tryThis: [
    "Find yourself: look for the figure that turns when you turn.",
    "Compare the 3-torus with the half-turn space, where every other copy is rotated.",
    "Try the Poincaré dodecahedral space, S³ divided by a group of 120 rotations.",
    "Under Observer boost, set β to 0.9 c: your copies ahead crowd together and turn blue.",
    "Turn on Show domain lattice to see the glued walls.",
  ],
  credits: [ROCKETBOX],
};

/**
 * Closed universes. A compact space is a quotient of S³, E³ or H³ by a group of isometries; from
 * inside it looks like the cover filled with copies of one fundamental domain, each moved by a
 * group element. Everything is drawn once per copy in sight, and the camera is carried back
 * through the glued face when it leaves the domain, as in quotient.rs of gr_raytracer.
 */
export const closedUniverses = (): Case =>
  splitWorld({
    knobs: CLOSED_KNOBS,
    about,
    sim: new ClosedSim(),
    view: new ClosedView(),
    mapOnStart: true,
  });
