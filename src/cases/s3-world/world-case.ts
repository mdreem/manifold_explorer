import type { Case } from "../../shell/case";
import type { About } from "../../shell/controls";
import { EZ_TREE, ROCKETBOX } from "../../shell/credits";
import { splitWorld } from "../../shell/split-world";
import { WORLD_KNOBS } from "./knobs";
import { WorldSim } from "./sim";
import { WorldView } from "./view";

const about: About = {
  title: "S³ world: people on the inner wall",
  summary:
    "A crowd walks on a sphere of radius ρ inside S³, with gravity pointing away from its centre. The ρ slider morphs the ground: below πR/2 it curves up like a bowl, at πR/2 it is a great sphere that looks flat to the horizon, and above it the same wall is the outside of a small planet.",
  tryThis: [
    "Drag Sphere radius ρ from Bowl through Flat to Planet.",
    "Press F to take off, fly up and look down at the world.",
    "Switch View to First person and look at the horizon.",
  ],
  credits: [ROCKETBOX, EZ_TREE],
};

/**
 * People on the inner wall of a geodesic sphere of radius ρ in S³, like on Earth. Gravity points
 * away from the centre c, walking is a rotation about c, and the radius knob morphs the world
 * from a bowl (ρ < πR/2) through a flat-looking great sphere (ρ = πR/2) to a planet (ρ > πR/2).
 */
export const s3World = (): Case =>
  splitWorld({ knobs: WORLD_KNOBS, about, sim: new WorldSim(), view: new WorldView() });
