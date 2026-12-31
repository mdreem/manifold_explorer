import type { Case } from "../../shell/case";
import type { About } from "../../shell/controls";
import { splitWorld } from "../../shell/split-world";
import { STAR_KNOBS } from "./knobs";
import { StarSim } from "./sim";
import { StarView } from "./view";

const about: About = {
  title: "Neutron star",
  summary:
    "Two suns' worth of matter in a ball 25 km across. It bends its own light so strongly that you see most of its far side from the front. Mass, size, turning speed and hot spots are those measured for the pulsar PSR J0740+6620. The coloured net is painted on as an aid. Nobody could visit: the tides would tear a ship apart, and the X-rays would do the rest.",
  tryThis: [
    "Switch “Light bending” off and on: the ground from round the back comes into view at the edge.",
    "Fly down to the ground (W) and look at the horizon: light bends down over it, so you see almost twice as far as on a ball without gravity.",
    "Watch a hot spot go round the back. It is gone for only a small part of each turn. That is how the star's size was measured.",
    "Choose “Orbit freely” and go closer: at 18 km from the centre an orbit takes half the speed of light.",
    "Make the star too small: from about 10 km on you see its whole surface at once, and the smaller it gets, the more of it you see twice, at the edge.",
  ],
};

/** A turning neutron star, seen by light that its gravity bends. */
export const neutronStar = (): Case =>
  splitWorld({
    knobs: STAR_KNOBS,
    about,
    sim: new StarSim(),
    view: new StarView(),
    mapOnStart: true,
  });
