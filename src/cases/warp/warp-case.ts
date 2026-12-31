import type { Case } from "../../shell/case";
import type { About } from "../../shell/controls";
import { splitWorld } from "../../shell/split-world";
import { WARP_KNOBS } from "./knobs";
import { WarpSim } from "./sim";
import { WarpView } from "./view";

const about: About = {
  title: "Warp drive",
  summary:
    "Alcubierre's warp bubble carries a patch of flat space along, faster than light if you like. The ship in it stands still in its own space, feels nothing, and its clocks run like those at home. The bubble itself is invisible: you see only what it does to the light that passes through it. It would take negative energy, and nobody knows how to make that in such amounts.",
  tryThis: [
    "Drag the warp speed slowly from 0.5 past 1 and look back: the stars behind redden and go dark, and above light speed some never reach you.",
    "Look exactly sideways: the stars there stay where they are and keep their colour, at any speed.",
    "Watch from outside at 2 c: you see nothing until the bubble is past. Then it is there twice, and the dark image without the ship goes back. Show the wall to see both clearly.",
    "Follow the ship alongside, change the distance, then switch to outside: it flies on from the very picture you had.",
    "Watch from where it arrives: another ship waits, and the bubble brakes and stops in front of it. By the time you see it come, it has long stopped.",
    "Set the speed of time to 0 while the bubble passes, and look around.",
    "Outside, fly into the middle of the track ahead of the bubble, and let it pick you up.",
  ],
};

/**
 * A warp bubble. At constant speed nothing changes with time when seen from the bubble, so what you see depends
 * only on where in its frame you are. Where it arrives and stops, the time counts too.
 */
export const warpDrive = (): Case =>
  splitWorld({
    knobs: WARP_KNOBS,
    about,
    sim: new WarpSim(),
    view: new WarpView(),
    mapOnStart: true,
  });
