import type { Case } from "../../shell/case";
import type { About } from "../../shell/controls";
import { splitWorld } from "../../shell/split-world";
import { FLIGHT_KNOBS } from "./knobs";
import { FlightSim } from "./sim";
import { FlightView } from "./view";

const about: About = {
  title: "S³ flight: inside the 3-sphere",
  summary:
    "You are inside S³, the three-dimensional surface of a four-dimensional ball. It is finite but has no edge: every straight line is a great circle of length 2πR. Light goes all the way round too, so you see every object twice, once directly and once from behind, through your antipode.",
  tryThis: [
    "Fly straight ahead for 2πR and you come back to where you started.",
    "Turn on Echo trail and look for your own trail ahead of you.",
    "Try the Antipodal lamp scene: its light refocuses on the far side of the sphere.",
    "Under Observer boost, set β to 0.9 c: straight rods bend into arcs and you see partly behind you.",
    "Switch off the antipodal pass to see what the second image adds.",
  ],
};

/**
 * Free flight through S³, among regular polytopes and other things that show its shape.
 */
export const s3Flight = (): Case =>
  splitWorld({
    knobs: FLIGHT_KNOBS,
    about,
    sim: new FlightSim(),
    view: new FlightView(),
  });
