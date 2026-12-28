import type { WorldClass } from "../shell/case";

/** The classes of worlds. The gallery has a section for each, in the order of `cases`. */

export const CURVED: WorldClass = {
  title: "Curved space",
  blurb: "Space itself bends: straight lines meet again, spread apart or twist.",
};

export const CLOSED: WorldClass = {
  title: "Closed universes",
  blurb: "Finite, with no edge: leave on one side and come back in on another.",
};

export const FAST: WorldClass = {
  title: "Near light speed",
  blurb: "No gravity, only speed: what moving almost as fast as light does to a view.",
};

export const COMPACT: WorldClass = {
  title: "Black holes and stars",
  blurb: "So dense that their gravity visibly bends the light that passes them.",
};

export const EXOTIC: WorldClass = {
  title: "Exotic spacetimes",
  blurb: "Solutions of Einstein's equations that nobody has ever seen in the sky.",
};

export const DEVELOPER: WorldClass = {
  title: "Developer",
  blurb: "For testing the app itself.",
};
