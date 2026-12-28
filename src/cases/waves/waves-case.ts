import type { Case } from "../../shell/case";
import type { About } from "../../shell/controls";
import { splitWorld } from "../../shell/split-world";
import { WAVE_KNOBS } from "./knobs";
import { WaveSim } from "./sim";
import { WaveView } from "./view";

const about: About = {
  title: "Gravitational wave",
  summary:
    "Two black holes, half a million suns each, circle each other and merge, and you hover half as far away as the Earth is from the Sun. Their gravitational wave stretches and squeezes space where you are, so the whole sky sways. Nothing is exaggerated: the stars move by up to a quarter of the Moon's width, which you see best through the telescope. At the end they do not go back all the way.",
  tryThis: [
    "Watch the telescope: the stars circle faster and wider until the holes merge, and then come to rest a little off.",
    "Set the speed of time to 10× and start four orbits before the merger.",
    "Tilt the orbit to 90° and watch one hole pass behind the other: its shadow becomes a ring.",
    "Go twice as far away: the stars sway half as much. The light of a lamp would fall to a quarter.",
    "Switch the wave off and on while time stands still, and look at the telescope.",
  ],
};

/** Two black holes merge, and their wave passes someone who hovers near them and looks at the stars. */
export const gravitationalWave = (): Case =>
  splitWorld({
    knobs: WAVE_KNOBS,
    about,
    sim: new WaveSim(),
    view: new WaveView(),
    mapOnStart: true,
  });
