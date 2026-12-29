import type { WorldClass } from "../shell/case";

/**
 * The classes of worlds. The gallery has a section for each, in the order of `cases`. A class
 * with subclasses is named only through them, so that no world stands outside a subheading.
 */

export const CURVED: WorldClass = {
  title: "Curved space",
  blurb: "Space itself bends: straight lines meet again, spread apart or twist.",
};

export const SPHERICAL: WorldClass = {
  parent: CURVED,
  title: "Spherical",
  blurb: "Straight lines meet again, and space is finite.",
};

export const HYPERBOLIC: WorldClass = {
  parent: CURVED,
  title: "Hyperbolic, and in between",
  blurb: "Straight lines spread apart, and a dial through every curvature.",
};

export const TWISTED: WorldClass = {
  parent: CURVED,
  title: "Twisted",
  blurb: "Different in different directions.",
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

export const ONE_BODY: WorldClass = {
  parent: COMPACT,
  title: "One on its own",
  blurb: "A hole or a star, to orbit, land on or fall into.",
};

export const TWO_BODIES: WorldClass = {
  parent: COMPACT,
  title: "Two together",
  blurb: "A pair at rest, and a pair that merges and shakes space.",
};

export const EXOTIC: WorldClass = {
  title: "Exotic spacetimes",
  blurb: "Solutions of Einstein's equations that nobody has ever seen in the sky.",
};

export const SHORTCUTS: WorldClass = {
  parent: EXOTIC,
  title: "Shortcuts",
  blurb: "Get there before light that takes the ordinary way.",
};

export const TIME_TRAVEL: WorldClass = {
  parent: EXOTIC,
  title: "Time travel",
  blurb: "Walk forward and arrive in your own past.",
};

export const NOISY: WorldClass = {
  parent: EXOTIC,
  title: "Random",
  blurb: "Dips and bumps of gravity everywhere, from as weak as they really are to absurd.",
};

export const DEVELOPER: WorldClass = {
  title: "Developer",
  blurb: "For testing the app itself.",
};
