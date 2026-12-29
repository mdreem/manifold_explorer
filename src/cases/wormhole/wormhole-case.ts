import type { Case } from "../../shell/case";
import type { About } from "../../shell/controls";
import { BLUE_MARBLE } from "../../shell/credits";
import { splitWorld } from "../../shell/split-world";
import { WORMHOLE_KNOBS } from "./knobs";
import { WormholeSim } from "./sim";
import { WormholeView } from "./view";

const about: About = {
  title: "Wormhole",
  summary:
    "A traversable throat joins two universes, each with its own sky: cool and blue on this side, warm with a red nebula on the other. Light passing through or near the throat is bent, so the other universe appears as a lensed disc, and once through, your own universe does.",
  tryThis: [
    "Fly through the throat and look back at the universe you came from.",
    "Compare the Ellis wormhole with the longer one built for Interstellar.",
    "Open the map (M) to see where you are on the embedding diagram.",
    "Set Flight to “Fly for real”: the keys fire an engine, you coast when you let go, and the view changes with your speed.",
    "Under Observer boost, boost along −ℓ at 0.9 c: the other universe shrinks to a small disc ahead while your sky crowds forward and turns blue.",
    "Fly round the planet to its night side: cities light up beyond the sunset.",
  ],
  credits: [BLUE_MARBLE],
};

/**
 * A traversable wormhole joining two universes, each with its own sky. Light and a coasting ship
 * follow the same spatial geodesics, because there is no gravity here.
 */
export const wormhole = (): Case =>
  splitWorld({
    knobs: WORMHOLE_KNOBS,
    about,
    sim: new WormholeSim(),
    view: new WormholeView(),
    mapOnStart: true,
  });
