import type { Case } from "../../shell/case";
import type { About } from "../../shell/controls";
import { BLUE_MARBLE, ROCKETBOX } from "../../shell/credits";
import { splitWorld } from "../../shell/split-world";
import { GODEL_KNOBS } from "./knobs";
import { GodelSim } from "./sim";
import { GodelView } from "./view";

const about: About = {
  title: "Gödel's universe",
  summary:
    "Kurt Gödel found in 1949 a universe that obeys Einstein's equations and in which all matter turns. Light is bent into circles there, so you see only so far, and past that some loops lead into your own past. It is empty and the same everywhere, so this one has a garden in it. Ours does not turn like this, as far as anyone can measure.",
  tryThis: [
    "Drag the rotation down to 0 and slowly up again, and watch the floor wind up around you.",
    "Wait for the time traveller: they come back from the left before they set off to the right. Compare their clocks.",
    "Look level, all the way round: the band at the horizon is you, seen from behind a few seconds ago.",
    "Walk under the column of lanterns and look straight up: each is a ball with rings around it.",
    "Follow the Earth on its way out. Its two images merge, and it is gone.",
  ],
  credits: [ROCKETBOX, BLUE_MARBLE],
};

/** Gödel's rotating universe, with a garden to see it by. */
export const godel = (): Case =>
  splitWorld({
    knobs: GODEL_KNOBS,
    about,
    sim: new GodelSim(),
    view: new GodelView(),
    mapOnStart: true,
  });
