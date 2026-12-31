import type { CaseEntry } from "../shell/case";
import {
  CLOSED,
  DEVELOPER,
  FAST,
  HYPERBOLIC,
  NOISY,
  ONE_BODY,
  SHORTCUTS,
  SPHERICAL,
  TIME_TRAVEL,
  TWISTED,
  TWO_BODIES,
} from "./classes";

/**
 * Every case the shell can switch to. The first one is the default. Each is loaded on first
 * use (a separate chunk), so the page starts with only the shell and the first world.
 */
export const cases: readonly CaseEntry[] = [
  {
    id: "s3-flight",
    title: "The 3-sphere",
    group: SPHERICAL,
    blurb: "S³: fly straight on and come back from behind, in a finite space with no edge.",
    mode: "fly",
    challenges: [
      { id: "antipode", text: "Reach your antipode, as far from the start as S³ allows." },
      { id: "home", text: "Come back to the start without turning round." },
    ],
    create: async () => (await import("./s3-flight/flight-case")).s3Flight(),
  },
  {
    id: "s3-world",
    title: "A world inside the 3-sphere",
    group: SPHERICAL,
    blurb: "Walk with a crowd on a sphere in S³ that morphs from bowl to flat ground to planet.",
    mode: "walk",
    challenges: [
      { id: "flat", text: "Make the ground flat (ρ = 0.5) and look to the horizon." },
      { id: "planet", text: "Turn the bowl into a planet (ρ above 0.5)." },
      { id: "flew", text: "Take off with F and see the whole world from above." },
    ],
    create: async () => (await import("./s3-world/world-case")).s3World(),
  },
  {
    id: "horosphere",
    title: "Flat ground in hyperbolic space",
    group: HYPERBOLIC,
    blurb:
      "A horosphere in H³: perfectly flat underfoot, yet it curves up like a bowl that never closes.",
    mode: "walk",
    challenges: [{ id: "flew", text: "Take off with F and look down at the horosphere." }],
    create: async () => (await import("./ground-walk/horosphere-case")).horosphereWorld(),
  },
  {
    id: "curvature",
    title: "The curvature dial",
    group: HYPERBOLIC,
    blurb: "One slider from hyperbolic through flat to spherical space: watch the same grid bend.",
    mode: "fly",
    challenges: [
      { id: "sweep", text: "Turn the dial all the way from H³ to S³ (or back)." },
      { id: "compare", text: "Switch to side by side and see all three spaces at once." },
    ],
    create: async () => (await import("./curvature/curvature-case")).curvatureDial(),
  },
  {
    id: "closed",
    title: "Closed universes",
    group: CLOSED,
    blurb: "Fly through a wall and come back through the opposite one. Every figure is you.",
    mode: "fly",
    challenges: [
      { id: "wall", text: "Fly through a wall and come back in through the glued one." },
      { id: "five", text: "Cross five walls in one trip." },
    ],
    create: async () => (await import("./closed/closed-case")).closedUniverses(),
  },
  {
    id: "torus-floor",
    title: "The endless floor",
    group: CLOSED,
    blurb:
      "A floor in a 3-torus: walk off one edge and come back at the other; overhead, the next floor.",
    mode: "walk",
    challenges: [
      { id: "mirrored", text: "In the Klein-bottle floor, walk until you come back mirrored." },
      { id: "flew", text: "Take off with F and fly into the copy above." },
    ],
    create: async () => (await import("./ground-walk/torus-case")).torusFloor(),
  },
  {
    id: "city",
    title: "Relativistic city",
    group: FAST,
    blurb: "A city where light is slow: race it, and watch streets bend and colours shift.",
    mode: "walk",
    challenges: [
      { id: "green", text: "Get so fast that a red traffic light looks green." },
      { id: "fast", text: "Pass 0.9 c." },
      { id: "turned", text: "Set off on the Twins' trip and reach the turn." },
      { id: "reunited", text: "Come home from the Twins' trip younger than your twin." },
      { id: "younger", text: "Come home from the Twins' trip at least 5 seconds younger." },
      { id: "flew", text: "Take off with F and see the city from above." },
    ],
    create: async () => (await import("./city/city-case")).cityCase(),
  },
  {
    id: "black-hole",
    title: "Black hole",
    group: ONE_BODY,
    blurb:
      "Orbit a black hole (or a compact star) with a glowing disc, every light ray bent by gravity.",
    mode: "fly",
    challenges: [
      { id: "close", text: "Hover closer than 4 M to the centre." },
      { id: "orbit", text: "Press “Orbit here” and ride a circular orbit." },
      { id: "horizon", text: "Switch the ship to free fall and fall through the horizon." },
    ],
    create: async () => (await import("./black-hole/bh-case")).blackHoleCase(),
  },
  {
    id: "two-black-holes",
    title: "Two black holes",
    group: TWO_BODIES,
    blurb:
      "Two shadows, with thin eyebrows beside them and thinner ones beside those: light between two holes is chaotic.",
    mode: "fly",
    challenges: [
      { id: "zoomed", text: "Zoom in 20 times and find an eyebrow of an eyebrow." },
      { id: "between", text: "Fly into the gap between the holes." },
      { id: "float", text: "In free fall, find what lets you float beside them for 5 seconds." },
    ],
    create: async () => (await import("./pair/pair-case")).twoBlackHoles(),
  },
  {
    id: "neutron-star",
    title: "Neutron star",
    group: ONE_BODY,
    blurb: "A star so dense that it bends its far side into view. Hover, orbit, or land on it.",
    mode: "fly",
    challenges: [
      { id: "flat", text: "Switch off light bending: how much is gone?" },
      { id: "orbit", text: "Ride a free orbit within 12 GM/c² of the centre (37 km)." },
      { id: "land", text: "Fly down to the ground." },
    ],
    create: async () => (await import("./neutron-star/neutron-star-case")).neutronStar(),
  },
  {
    id: "wormhole",
    title: "Wormhole",
    group: SHORTCUTS,
    blurb: "Fly through a throat into a second universe and look back.",
    mode: "fly",
    challenges: [
      { id: "through", text: "Fly through the throat into the other universe." },
      { id: "back", text: "Come back home through the throat." },
      { id: "swung", text: "Swing round the throat and come out on the side you came from." },
    ],
    create: async () => (await import("./wormhole/wormhole-case")).wormhole(),
  },
  {
    id: "warp",
    title: "Warp drive",
    group: SHORTCUTS,
    blurb:
      "Ride Alcubierre's warp bubble past light speed, or watch it fly past and bend the stars.",
    mode: "fly",
    challenges: [
      { id: "passed", text: "From outside, watch a bubble pass that is faster than light." },
      { id: "carried", text: "From outside, get in its way and let it pick you up." },
    ],
    create: async () => (await import("./warp/warp-case")).warpDrive(),
  },
  {
    id: "waves",
    title: "Gravitational wave",
    group: TWO_BODIES,
    blurb: "Hover near two black holes that merge, and watch their wave sway the stars.",
    mode: "fly",
    challenges: [
      { id: "merged", text: "Be there when the two holes merge." },
      { id: "quiet", text: "Wait until the wave has passed, and see how far off the stars stay." },
    ],
    create: async () => (await import("./waves/waves-case")).gravitationalWave(),
  },
  {
    id: "noise",
    title: "Noisy space",
    group: NOISY,
    blurb:
      "Space with random dips and bumps of gravity. One slider from flat, past what is real, to chaos.",
    mode: "fly",
    challenges: [
      { id: "inside", text: "Fly into the noise." },
      { id: "wall", text: "Put up the wall in the sun, and fly round to see the light on it." },
      { id: "real", text: "Set the strength to Real and zoom in 50 times to notice it." },
    ],
    create: async () => (await import("./noise/noise-case")).noisySpace(),
  },
  {
    id: "godel",
    title: "Gödel's universe",
    group: TIME_TRAVEL,
    blurb:
      "A universe that turns: light goes in circles, and a walker is back before they set off.",
    mode: "fly",
    challenges: [
      { id: "twice", text: "Wait until the traveller is there twice." },
      { id: "wound", text: "Go from flat space (0) to 4 turns per minute." },
      { id: "vanished", text: "Watch the Earth go past the edge of sight." },
    ],
    create: async () => (await import("./godel/godel-case")).godel(),
  },
  {
    id: "thurston",
    title: "Twisted spaces",
    group: TWISTED,
    blurb:
      "Nil and Sol, two Thurston geometries: spaces that look different in different directions.",
    mode: "fly",
    challenges: [
      { id: "cell", text: "Fly out of the cell and come back in through a glued face." },
      { id: "sol", text: "Switch to Sol and fly through three cells." },
    ],
    create: async () => (await import("./thurston/thurston-case")).twistedSpaces(),
  },
  {
    id: "test",
    title: "Test pattern",
    group: DEVELOPER,
    blurb: "A smoke test for the renderer.",
    mode: "fly",
    create: async () => new (await import("./test/test-case")).TestCase(),
    dev: true,
  },
];
