import type { CaseEntry, Highlight } from "../shell/case";

/**
 * Every case the shell can switch to. The first one is the default. Each is loaded on first
 * use (a separate chunk), so the page starts with only the shell and the first world.
 */
export const cases: readonly CaseEntry[] = [
  {
    id: "s3-flight",
    title: "The 3-sphere",
    group: "Curved space",
    blurb: "S³: fly straight on and come back from behind, in a finite space with no edge.",
    mode: "fly",
    create: async () => new (await import("./s3-flight/flight-case")).S3FlightCase(),
  },
  {
    id: "s3-world",
    title: "A world inside the 3-sphere",
    group: "Curved space",
    blurb: "Walk with a crowd on a sphere in S³ that morphs from bowl to flat ground to planet.",
    mode: "walk",
    create: async () => new (await import("./s3-world/world-case")).S3WorldCase(),
  },
  {
    id: "horosphere",
    title: "Flat ground in hyperbolic space",
    group: "Curved space",
    blurb:
      "A horosphere in H³: perfectly flat underfoot, yet it curves up like a bowl that never closes.",
    mode: "walk",
    create: async () => new (await import("./ground-walk/horosphere-case")).HorosphereCase(),
  },
  {
    id: "closed",
    title: "Closed universes",
    group: "Closed universes",
    blurb: "Fly through a wall and come back through the opposite one. Every figure is you.",
    mode: "fly",
    create: async () => new (await import("./closed/closed-case")).ClosedCase(),
  },
  {
    id: "torus-floor",
    title: "The endless floor",
    group: "Closed universes",
    blurb:
      "A floor in a 3-torus: walk off one edge and come back at the other; overhead, the next floor.",
    mode: "walk",
    create: async () => new (await import("./ground-walk/torus-case")).TorusFloorCase(),
  },
  {
    id: "black-hole",
    title: "Black hole",
    group: "Gravity",
    blurb:
      "Orbit a black hole (or a compact star) with a glowing disc, every light ray bent by gravity.",
    mode: "fly",
    create: async () => new (await import("./black-hole/bh-case")).BlackHoleCase(),
  },
  {
    id: "wormhole",
    title: "Wormhole",
    group: "Gravity",
    blurb: "Fly through a throat into a second universe and look back.",
    mode: "fly",
    create: async () => new (await import("./wormhole/wormhole-case")).WormholeCase(),
  },
  {
    id: "thurston",
    title: "Twisted spaces",
    group: "Thurston geometries",
    blurb:
      "Nil and Sol, two Thurston geometries: spaces that look different in different directions.",
    mode: "fly",
    create: async () => new (await import("./thurston/thurston-case")).ThurstonCase(),
  },
  {
    id: "test",
    title: "Test pattern",
    group: "Developer",
    blurb: "A smoke test for the renderer.",
    mode: "fly",
    create: async () => new (await import("./test/test-case")).TestCase(),
    dev: true,
  },
];

/** Extra gallery tiles: worlds opened with a notable scene or space selected. */
export const highlights: readonly Highlight[] = [
  {
    caseId: "closed",
    title: "Seifert–Weber space",
    blurb:
      "A hyperbolic dodecahedron, opposite faces glued after a 3/10 turn; copies shrink fast with distance.",
    params: { space: "seifert-weber" },
    thumb: "hl-seifert-weber",
  },
  {
    caseId: "torus-floor",
    title: "Klein-bottle floor",
    blurb: "Walk far enough and you come back as your mirror image.",
    params: { space: "mirror-flip" },
    thumb: "hl-mirror-flip",
  },
  {
    caseId: "black-hole",
    title: "Spinning black hole",
    blurb: "A fast Kerr hole: the shadow flattens on the side spinning towards you.",
    params: { spin: "0.9" },
    thumb: "hl-spin",
  },
  {
    caseId: "thurston",
    title: "Sol",
    blurb: "One direction stretches while another squeezes: the strangest of the eight geometries.",
    params: { geom: "sol" },
    thumb: "hl-sol",
  },
];
