import type { Case } from "../../shell/case";
import type { About } from "../../shell/controls";
import { splitWorld } from "../../shell/split-world";
import { PAIR_KNOBS } from "./knobs";
import { PairSim } from "./sim";
import { PairView } from "./view";

const about: About = {
  title: "Two black holes",
  summary:
    "Two black holes side by side, and what they do to the light of the stars. Beside each shadow lie thinner ones, the eyebrows: light that went round one hole and into the other. Beside those lie thinner ones still, without end. The holes stand still because each carries the largest charge a black hole can have, and the charges push as hard as gravity pulls. This is an exact solution of Einstein's equations, and nothing in the bending is exaggerated. But real black holes have next to no charge: a real pair would circle and merge.",
  tryThis: [
    "Zoom in on the edge of a shadow, 5, 20, 100 times. There are always more shadows beside it.",
    "Colour the shadows to see which hole each one belongs to. The eyebrow beside the left shadow belongs to the right hole.",
    "Drag the distance from 8 down to 0 and watch two shadows become one. They reach for each other but never simply overlap.",
    "Set the distance to 1: here light can circle between the holes for good, and the shadows get frayed edges.",
    "Fly round to one end, until one hole is behind the other: its shadow becomes a ring.",
    "Switch the ship to free fall, then give it the charge of the holes. It floats, and that is all that keeps the holes apart.",
    "Choose the coloured sky to see where on the sky the light at each place comes from.",
    "Open the map (M) and zoom in: rays that start side by side end in different places. That is chaos.",
  ],
};

/** Two black holes held apart by their charges (Majumdar–Papapetrou), and a ship near them. */
export const twoBlackHoles = (): Case =>
  splitWorld({
    knobs: PAIR_KNOBS,
    about,
    sim: new PairSim(),
    view: new PairView(),
    mapOnStart: true,
  });
