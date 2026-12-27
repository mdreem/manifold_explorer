import type { Case } from "../../shell/case";
import type { About } from "../../shell/controls";
import { EZ_TREE, ROCKETBOX } from "../../shell/credits";
import { splitWorld } from "../../shell/split-world";
import { TORUS_FLOOR } from "./torus";
import { GroundWalkSim } from "./sim";
import { GroundWalkView } from "./view";

const about: About = {
  title: "3-torus floor: walking in a closed flat universe",
  summary:
    "The floor is part of a finite flat universe whose opposite walls are glued together. Walk off one edge and you come back at the other; overhead you see the floor of the next copy from below, and through the gaps the one under you. The letter F under each floor shows how that copy is placed: the same way in the 3-torus, upside down in the half-turn space, and in mirrored rows with the mirror flip, whose floor is a Klein bottle.",
  tryThis: [
    "Look up and read the letters: upright, upside down or mirrored, depending on the universe.",
    "Follow the red and blue arrows: edges with the same arrows are the same edge.",
    "Switch View to First person: the people ahead who walk as you do are you.",
    "Pick the mirror flip and walk until you come back mirrored.",
    "Set gravity to 0, jump, and float up into the copy above.",
    "Press F to take off and fly up through the ceiling into the next copy.",
  ],
  credits: [ROCKETBOX, EZ_TREE],
};

/** Walking on the floor of a closed flat universe: see torus.ts. */
export const torusFloor = (): Case =>
  splitWorld({
    knobs: TORUS_FLOOR.knobs,
    about,
    sim: new GroundWalkSim(TORUS_FLOOR),
    view: new GroundWalkView(TORUS_FLOOR),
  });
