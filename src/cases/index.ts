import type { CaseEntry, Highlight } from "../shell/case";

/**
 * Every case the shell can switch to. The first one is the default. Each is loaded on first
 * use (a separate chunk), so the page starts with only the shell and the first world.
 */
export const cases: readonly CaseEntry[] = [
  {
    id: "s3-flight",
    title: "S³ flight",
    group: "Curved space",
    blurb: "Fly straight on and come back from behind: a finite space with no edge.",
    mode: "fly",
    create: async () => new (await import("./s3-flight/flight-case")).S3FlightCase(),
  },
  {
    id: "s3-world",
    title: "S³ world (inner wall)",
    group: "Curved space",
    blurb: "Walk with a crowd on a ground that morphs from bowl to flat to planet.",
    mode: "walk",
    create: async () => new (await import("./s3-world/world-case")).S3WorldCase(),
  },
  {
    id: "horosphere",
    title: "H³ horosphere (walk)",
    group: "Curved space",
    blurb: "Flat ground in hyperbolic space: a bowl that never closes.",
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
    title: "3-torus floor (walk)",
    group: "Closed universes",
    blurb: "Walk off the edge and come back at the other; overhead, the next floor.",
    mode: "walk",
    create: async () => new (await import("./ground-walk/torus-case")).TorusFloorCase(),
  },
  {
    id: "black-hole",
    title: "Black hole / compact star",
    group: "Gravity",
    blurb: "Orbit a black hole with a glowing disc, every light ray bent by gravity.",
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
    title: "Nil and Sol",
    group: "Thurston geometries",
    blurb: "Spaces that look different in different directions.",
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
    caseId: "s3-flight",
    title: "Antipodal lamp",
    blurb: "A lamp's light spreads out, then refocuses on the far side of S³.",
    params: { scene: "lamp" },
  },
  {
    caseId: "closed",
    title: "Poincaré dodecahedral space",
    blurb: "S³ divided by 120 rotations: twelve glued pentagonal faces.",
    params: { space: "poincare" },
  },
  {
    caseId: "torus-floor",
    title: "Klein-bottle floor",
    blurb: "Walk far enough and you come back as your mirror image.",
    params: { space: "mirror-flip" },
  },
  {
    caseId: "black-hole",
    title: "Spinning black hole",
    blurb: "A fast Kerr hole: the shadow flattens on the side spinning towards you.",
    params: { spin: "0.9" },
  },
];
