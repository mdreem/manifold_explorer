import type { Case } from "../../shell/case";
import type { About } from "../../shell/controls";
import { splitWorld } from "../../shell/split-world";
import { NOISE_KNOBS } from "./knobs";
import { NoiseSim } from "./sim";
import { NoiseView } from "./view";

const about: About = {
  title: "Noisy space",
  summary:
    "A ball of space whose geometry is random: dips and bumps of gravity, as if matter were strewn about in lumps. You see the ball only by what it does to the light behind it. Real space is like this too, but far weaker. Lumps of dark matter bend light by seconds of arc, and astronomers map them by the galaxies that they stretch. That is the mark “Real”, and you need the zoom to notice it. Everything stronger here is a what-if: no known matter could be strewn like that, and the bumps would take negative mass.",
  tryThis: [
    "Drag the strength slowly from flat to chaos. First galaxies are stretched into arcs, then the Earth is there twice, then in pieces.",
    "Put a wall in the sun behind it and fly round to look at it: bright lines, as on the floor of a swimming pool. They are called caustics.",
    "Move the wall away: the lines get sharp, cross, and spread.",
    "Set the strength to Real and the zoom to 100, then switch between Real and Flat. The shift is small, and telescopes can not see it, since nobody knows where a galaxy would be without it. They see how it stretches shapes.",
    "Switch on “Show the lumps” and compare: blue dips magnify what is behind them, orange bumps shrink it.",
    "Add fine structure: glass turns into frosted glass.",
    "Fly into the ball. The sky around you is as twisted as the ball was from outside, and your clock runs faster or slower from place to place.",
    "Look at the map (M) while you drag the sliders: it shows the depth of gravity as a landscape, with the light that crosses it. Click it to enlarge it. Light is drawn in by the blue dips and pushed away by the orange bumps.",
  ],
};

/** A ball filled with a random gravitational potential, and light through it. */
export const noisySpace = (): Case =>
  splitWorld({
    knobs: NOISE_KNOBS,
    about,
    sim: new NoiseSim(),
    view: new NoiseView(),
    mapOnStart: true,
  });
