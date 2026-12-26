import type { Case } from "../../shell/case";
import type { About } from "../../shell/controls";
import { EZ_TREE, ROCKETBOX } from "../../shell/credits";
import { splitWorld } from "../../shell/split-world";
import { HOROSPHERE } from "./horosphere";
import { GroundWalkSim } from "./sim";
import { GroundWalkView } from "./view";

const about: About = {
  title: "H³ horosphere: flat ground in hyperbolic space",
  summary:
    "A horosphere is a surface of hyperbolic space whose own geometry is exactly flat, yet H³ bends it. Standing inside the horoball, the ground rises all round like a bowl that never closes; standing outside, it falls away like a small planet that never ends. A lattice closes it into a torus, so the crowd and the trees repeat.",
  tryThis: [
    "Switch Stand between inside and outside the horoball.",
    "Make the curvature radius R small to exaggerate the bending.",
    "Walk in one direction until you meet the same trees again.",
    "Press F to take off and look down: the ground keeps curving away.",
  ],
  credits: [ROCKETBOX, EZ_TREE],
};

/** Walking on a horosphere in H³: see horosphere.ts. */
export const horosphereWorld = (): Case =>
  splitWorld({
    knobs: HOROSPHERE.knobs,
    about,
    sim: new GroundWalkSim(HOROSPHERE),
    view: new GroundWalkView(HOROSPHERE),
  });
