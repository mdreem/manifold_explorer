import type { Case } from "../../shell/case";
import type { About } from "../../shell/controls";
import { splitWorld } from "../../shell/split-world";
import { THURSTON_KNOBS } from "./knobs";
import { ThurstonSim } from "./sim";
import { ThurstonView } from "./view";

const about: About = {
  title: "Nil and Sol",
  summary:
    "Two of Thurston's eight geometries, and neither looks the same in every direction. In Nil, moving sideways twists you; in Sol, space stretches along one axis and squeezes along another. Each is shown as a closed manifold, so one ball with three coloured arms appears again and again along different geodesics.",
  tryThis: [
    "Fly sideways in Nil and watch the view twist.",
    "Switch to Sol and compare the red and green directions.",
    "Turn on Tint each copy to tell the copies apart.",
  ],
};

/**
 * Closed Nil and Sol manifolds, ray-marched. One ball with three coloured arms (along e1, e2, e3
 * at its centre) sits in a box that the lattice glues into a closed space; every other ball is
 * the same one seen along another geodesic.
 */
export const twistedSpaces = (): Case =>
  splitWorld({
    knobs: THURSTON_KNOBS,
    about,
    sim: new ThurstonSim(),
    view: new ThurstonView(),
  });
