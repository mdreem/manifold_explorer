import type { CaseEntry } from "../shell/case";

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
    challenges: [
      { id: "antipode", text: "Reach your antipode, as far from the start as S³ allows." },
      { id: "home", text: "Come back to the start without turning round." },
    ],
    create: async () => new (await import("./s3-flight/flight-case")).S3FlightCase(),
  },
  {
    id: "s3-world",
    title: "A world inside the 3-sphere",
    group: "Curved space",
    blurb: "Walk with a crowd on a sphere in S³ that morphs from bowl to flat ground to planet.",
    mode: "walk",
    challenges: [
      { id: "flat", text: "Make the ground flat (ρ = 0.5) and look to the horizon." },
      { id: "planet", text: "Turn the bowl into a planet (ρ above 0.5)." },
      { id: "flew", text: "Take off with F and see the whole world from above." },
    ],
    create: async () => new (await import("./s3-world/world-case")).S3WorldCase(),
  },
  {
    id: "horosphere",
    title: "Flat ground in hyperbolic space",
    group: "Curved space",
    blurb:
      "A horosphere in H³: perfectly flat underfoot, yet it curves up like a bowl that never closes.",
    mode: "walk",
    challenges: [{ id: "flew", text: "Take off with F and look down at the horosphere." }],
    create: async () => new (await import("./ground-walk/horosphere-case")).HorosphereCase(),
  },
  {
    id: "curvature",
    title: "The curvature dial",
    group: "Curved space",
    blurb: "One slider from hyperbolic through flat to spherical space: watch the same grid bend.",
    mode: "fly",
    challenges: [
      { id: "sweep", text: "Turn the dial all the way from H³ to S³ (or back)." },
      { id: "compare", text: "Switch to side by side and see all three spaces at once." },
    ],
    create: async () => new (await import("./curvature/curvature-case")).CurvatureCase(),
  },
  {
    id: "closed",
    title: "Closed universes",
    group: "Closed universes",
    blurb: "Fly through a wall and come back through the opposite one. Every figure is you.",
    mode: "fly",
    challenges: [
      { id: "wall", text: "Fly through a wall and come back in through the glued one." },
      { id: "five", text: "Cross five walls in one trip." },
    ],
    create: async () => new (await import("./closed/closed-case")).ClosedCase(),
  },
  {
    id: "torus-floor",
    title: "The endless floor",
    group: "Closed universes",
    blurb:
      "A floor in a 3-torus: walk off one edge and come back at the other; overhead, the next floor.",
    mode: "walk",
    challenges: [
      { id: "mirrored", text: "In the Klein-bottle floor, walk until you come back mirrored." },
      { id: "flew", text: "Take off with F and fly into the copy above." },
    ],
    create: async () => new (await import("./ground-walk/torus-case")).TorusFloorCase(),
  },
  {
    id: "city",
    title: "Relativistic city",
    group: "Near light speed",
    blurb: "A city where light is slow: race it, and watch streets bend and colours shift.",
    mode: "walk",
    challenges: [
      { id: "green", text: "Get so fast that a red traffic light looks green." },
      { id: "fast", text: "Pass 0.9 c." },
      { id: "flew", text: "Take off with F and see the city from above." },
    ],
    create: async () => new (await import("./city/city-case")).CityCase(),
  },
  {
    id: "black-hole",
    title: "Black hole",
    group: "Gravity",
    blurb:
      "Orbit a black hole (or a compact star) with a glowing disc, every light ray bent by gravity.",
    mode: "fly",
    challenges: [
      { id: "close", text: "Hover closer than 4 M to the centre." },
      { id: "orbit", text: "Press “Orbit here” and ride a circular orbit." },
      { id: "horizon", text: "Switch the ship to free fall and fall through the horizon." },
    ],
    create: async () => new (await import("./black-hole/bh-case")).BlackHoleCase(),
  },
  {
    id: "wormhole",
    title: "Wormhole",
    group: "Gravity",
    blurb: "Fly through a throat into a second universe and look back.",
    mode: "fly",
    challenges: [
      { id: "through", text: "Fly through the throat into the other universe." },
      { id: "back", text: "Come back home through the throat." },
    ],
    create: async () => new (await import("./wormhole/wormhole-case")).WormholeCase(),
  },
  {
    id: "thurston",
    title: "Twisted spaces",
    group: "Thurston geometries",
    blurb:
      "Nil and Sol, two Thurston geometries: spaces that look different in different directions.",
    mode: "fly",
    challenges: [
      { id: "cell", text: "Fly out of the cell and come back in through a glued face." },
      { id: "sol", text: "Switch to Sol and fly through three cells." },
    ],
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
