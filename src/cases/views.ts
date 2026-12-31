import type { StartView } from "../shell/case";
import * as flights from "./wormhole/flights";

/**
 * Starting views: worlds opened with a notable scene, space or camera pose. The gallery shows
 * them as tiles and each world's panel lists its own as buttons.
 *
 * `at` is a camera pose as in a shared link. For the walking pose of the S³ world it is
 * p1_0_(place: 3)_(direction: 3)_(height)_(pitch), where pitch 0.35 looks level and less looks up.
 */
export const views: readonly StartView[] = [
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
    caseId: "torus-floor",
    title: "Turned floors",
    blurb: "Half-turn space: every floor is turned round against the one below, letters and all.",
    params: {
      space: "half-turn",
      crowd: "0",
      at: "p1_0_1_0_0_0_0_0_1_0_0_-1_0_0_4_4_0_1_0_-0.35",
    },
    thumb: "view-half-turn",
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
  {
    caseId: "s3-flight",
    title: "Hopf fibres",
    blurb: "S³ filled with circles, every two of them linked, no two of them touching.",
    params: { scene: "hopf" },
    thumb: "view-hopf",
  },
  {
    caseId: "s3-world",
    title: "The back of your head",
    blurb:
      "First person: light runs all the way round S³, so straight ahead you see yourself from behind.",
    params: {
      view: "eye",
      R: "15",
      rho: "0.72",
      crowd: "0",
      trees: "2",
      houses: "0",
      at: "p1_0_0_0_1_0.7_-0.7_0_0_0.1",
    },
    thumb: "view-back-of-head",
  },
  {
    caseId: "s3-world",
    title: "Open country",
    blurb:
      "A wide, flat world with few trees and houses, so you can see the ground rise into the sky.",
    params: { R: "40", rho: "0.5", trees: "2", houses: "0.5", crowd: "60" },
    thumb: "view-open-country",
  },
  {
    caseId: "s3-world",
    title: "Inside a ball",
    blurb: "A small, deep bowl: people walk up the walls and over your head.",
    params: {
      R: "30",
      rho: "0.12",
      trees: "10",
      houses: "2",
      crowd: "60",
      at: "p1_0_0_0_1_1_0_0_0_0",
    },
    thumb: "view-inside-a-ball",
  },
  {
    caseId: "s3-world",
    title: "Tiny planet",
    blurb: "The same ground turned inside out: a planet you can walk round in half a minute.",
    params: {
      R: "15",
      rho: "0.85",
      trees: "15",
      houses: "2",
      crowd: "12",
      camDistance: "9",
      at: "p1_0_0_0_1_1_0_0_0_0.5",
    },
    thumb: "view-tiny-planet",
  },
  {
    caseId: "horosphere",
    title: "The endless planet",
    blurb:
      "Outside the horoball: it falls away like a tiny planet, yet its surface is flat and never ends.",
    params: { side: "outside", R: "6" },
    thumb: "view-endless-planet",
  },
  {
    caseId: "closed",
    title: "A crowd of you",
    blurb:
      "A 3-torus without its walls drawn: one person, seen again and again in every direction.",
    params: { space: "three-torus", lattice: "0" },
    thumb: "view-crowd-of-you",
  },
  {
    caseId: "torus-floor",
    title: "Your own back",
    blurb: "First person in a small 3-torus: the person ahead of you, 8 m away, is you.",
    params: { size: "8", view: "eye", crowd: "0", fog: "0" },
    thumb: "view-own-back",
  },
  {
    caseId: "black-hole",
    title: "Disc edge-on",
    blurb:
      "Level with the disc: gravity lifts its far side over the shadow and folds it underneath.",
    params: {
      discOut: "16",
      at: "p1_0_-26_0_1.8_-0.960865_-0.0796742_0_0.00551591_0_-1_0_0.0690655_0_0.997612_-0.997612_0_0.0690655_0",
    },
    thumb: "view-edge-on",
  },
  {
    caseId: "black-hole",
    title: "Jets",
    blurb:
      "Hot, see-through gas falls into a fast-spinning hole, and jets shoot out along the axis. The jet that comes towards you is the brighter one.",
    params: {
      spin: "0.94",
      jets: "1",
      discKind: "thick",
      flowGain: "0.8",
      jetGain: "0.2",
      at: "p1_0_42.8069_0_13.9058_-0.977526_0.0432297_-0.000903021_0.0140493_0_1_-0_-0.308956_0_0.951076_0.951076_0_0.308956_0",
    },
    thumb: "view-jets",
  },
  {
    caseId: "black-hole",
    title: "A jet from far away",
    blurb:
      "3,000 M out, with a long exposure for the faint jets. Knots in the jet that comes towards you look longer and faster than those in the other one.",
    params: {
      spin: "0.94",
      jets: "1",
      discKind: "thick",
      flowGain: "0.8",
      jetGain: "0.2",
      jetReach: "100000",
      jetExposure: "3.7",
      jetKnotEvery: "600",
      jetKnotLength: "150",
      timeScale: "100",
      fov: "60",
      at: "p1_0_2598.08_0_1500_-0.999667_0.000577543_0_0.000333445_-0.453154_0.422618_0.784886_-0.211309_-0.906308_0.365998_0.866025_0_0.5_0",
    },
    thumb: "view-jet-far",
  },
  {
    caseId: "black-hole",
    title: "Just above the horizon",
    blurb:
      "Hovering at r = 2.3 M over the falling gas and looking up: the whole sky shrinks to a round window, with the disc's light squeezed round it.",
    params: {
      fov: "120",
      discOut: "25",
      at: "p1_0_-1.7619_0_1.47841_-0.361158_-1.84442_0_1.54765_0_1_0_0.642788_0_0.766044_0.766044_0_-0.642788_0",
    },
    thumb: "view-porthole",
  },
  {
    caseId: "two-black-holes",
    title: "Shadows without end",
    blurb:
      "The left edge, 12 times larger and coloured by hole: every shadow has a thinner one of the other hole beside it.",
    params: { zoom: "12", paint: "1", at: "p1_0_-15_1.5_0_0_0_0_0_1_0.420521_-0.90181_0.0995037" },
    thumb: "view-pair-eyebrows",
  },
  {
    caseId: "two-black-holes",
    title: "A shadow like a ring",
    blurb:
      "One hole right behind the other: light comes round the near one on all sides, or falls into the far one.",
    params: { at: "p1_-15_-0.4_0.3_0_0_0_0_0_1_-0.999445_-0.0266519_0.0199889" },
    thumb: "view-pair-ring",
  },
  {
    caseId: "two-black-holes",
    title: "Frayed edges",
    blurb:
      "At a distance of 1 M light can circle between the holes for good. The shadows get wild where it nearly does.",
    params: {
      apart: "1",
      zoom: "8",
      paint: "1",
      at: "p1_0_-15_1.5_0_0_0_0_0_1_-5.77949e-17_-0.943862_-0.33034",
    },
    thumb: "view-pair-frayed",
  },
  {
    caseId: "two-black-holes",
    title: "Between two black holes",
    blurb:
      "In the gap: a wall of darkness on either side, and the sky squeezed into the band that is left.",
    params: { apart: "3", fov: "100", at: "p1_0_-0.6_0.1_0_0_0_0_0_1_0.287348_-0.957826_0" },
    thumb: "view-pair-gap",
  },
  {
    caseId: "city",
    title: "A red light turns green",
    blurb: "At 0.2 c the red lamp ahead looks green, and trees glow pink with their infrared.",
    params: { beta: "0.2", fov: "50", at: "p1_33_1.65_50_0.2_0.1_0_9" },
    thumb: "view-red-light",
  },
  {
    caseId: "city",
    title: "The city at 0.9 c",
    blurb: "Houses beside and behind you crowd into the picture, in true colours.",
    params: { beta: "0.9", doppler: "0", at: "p1_32_1.65_25_0_0.06_0_9" },
    thumb: "view-city-fast",
  },
  {
    caseId: "city",
    title: "Cars at 0.8 c",
    blurb: "You stand still and the cars race: short, turned, blue coming and dark going.",
    params: { traffic: "0.8", density: "1", at: "p1_38_1.65_16_-0.9_0_0_5" },
    thumb: "view-fast-cars",
  },
  {
    caseId: "city",
    title: "The twin paradox",
    blurb: "Drive up the street and back at 0.8 c, and come home younger than your twin.",
    params: { twins: "travel", tripSpeed: "0.8", map: "1" },
    thumb: "view-twins",
  },
  {
    caseId: "warp",
    title: "Faster than its own light",
    blurb:
      "From outside, just after a bubble went by at 2 c: a dark lens with its own small world, and the last of its older light behind it.",
    params: { seat: "outside", warp: "2", at: "p1_-16_-9_0.6_0_0_1_0_-1_0_0" },
    thumb: "view-warp-outside",
  },
  {
    caseId: "warp",
    title: "There twice, and going back",
    blurb:
      "From above, slowed down: a bubble at 2 c comes into sight and splits. One image flies on with the ship, the other goes back. The wall is painted.",
    params: {
      ...{ seat: "outside", warp: "2", wall: "1", timeScale: "0.7", fov: "100" },
      at: "p1_-14_-9_8_-0.3136_0.6273_0.7128_0.3188_-0.6376_0.7013_0",
    },
    thumb: "view-warp-twice",
  },
  {
    caseId: "warp",
    title: "Looking back at 2 c",
    blurb: "Straight behind it is black: light from there can not catch up with the ship.",
    params: { warp: "2", at: "p1_0_0_0_0_0_1_0.94_-0.34_0_0" },
    thumb: "view-warp-back",
  },
  {
    caseId: "warp",
    title: "Just below light speed",
    blurb: "A bubble at 0.9 c passes: the grid bunches up in front of it and is torn out behind.",
    params: { seat: "outside", warp: "0.9", at: "p1_-8_-9_0.6_0_0_1_0_-1_0_0" },
    thumb: "view-warp-slow",
  },
  {
    caseId: "warp",
    title: "Alongside at 2 c",
    blurb:
      "The picture keeps up with the ship while the track races by. Choose how far away you are.",
    params: { seat: "alongside", warp: "2" },
    thumb: "view-warp-alongside",
  },
  {
    caseId: "noise",
    title: "Light on a pool floor",
    blurb:
      "Sunlight through noisy space draws bright lines on a wall, the caustics. Move the wall away and watch them cross.",
    params: {
      behind: "wall",
      distance: "22",
      strength: "-2.4",
      fov: "80",
      at: "p1_-9_8_5_0.1914_0.268_0.9442_-0.5488_-0.7683_0.3293",
    },
    thumb: "view-noise-wall",
  },
  {
    caseId: "noise",
    title: "The Earth in pieces",
    blurb: "Stronger noise: light from one Earth gets here by many ways, and each gives an image.",
    params: { strength: "-1.6", size: "2", pattern: "1" },
    thumb: "view-noise-pieces",
  },
  {
    caseId: "noise",
    title: "As weak as it really is",
    blurb:
      "Lumps as deep as clusters of galaxies, through a long lens. Press “Flat” to see how little the galaxies move.",
    params: {
      ...{ strength: "-5", size: "1.2", zoom: "60", behind: "sky" },
      at: "p1_0_-21_0_0.025031_-0.15644_0.98737_0.156_-0.97497_-0.15843",
    },
    thumb: "view-noise-real",
  },
  {
    caseId: "noise",
    title: "Frosted glass",
    blurb: "Fine structure on top of the large lumps.",
    params: { strength: "-2.2", fine: "0.4" },
    thumb: "view-noise-frosted",
  },
  {
    caseId: "noise",
    title: "In the thick of it",
    blurb: "From inside: arcs all round, and nothing is where it seems to be.",
    params: { strength: "-1.7", behind: "sky", fov: "95", at: "p1_0_-3_0_0_0_1_0_-1_0" },
    thumb: "view-noise-inside",
  },
  {
    caseId: "godel",
    title: "One traveller, twice",
    blurb: "Back from a loop into the past, with the clock to prove it, and about to leave on it.",
    params: { at: "p1_0_0_1.686_0_0_1_0_-1_0_-8_10" },
    thumb: "view-godel-twice",
  },
  {
    caseId: "godel",
    title: "Lanterns with rings",
    blurb:
      "Straight up along a column of lanterns. Light goes round, so each is also a ring or more.",
    params: { fov: "110", at: "p1_-3_-2.5_1.686_0_1_0_0_0_-1_-44_10" },
    thumb: "view-godel-rings",
  },
  {
    caseId: "godel",
    title: "The Earth at the edge of sight",
    blurb:
      "Front and mirrored back of one Earth are about to merge. A little further out it is gone.",
    params: {
      earth: "still",
      earthAt: "0.93",
      fov: "60",
      at: "p1_0_0_1.686_-0.12_0.09_0.98_0.8_-0.58_0.15_-44_0",
    },
    thumb: "view-godel-earth",
  },
  {
    caseId: "godel",
    title: "Yourself, all round",
    blurb:
      "Close to the horizon: a red jumper and dark trousers, drawn out all the way round. They are yours.",
    params: { fov: "30", earth: "none", traveller: "0", at: "p1_0_0_1.686_0_0_1_0.8_0.6_0_-44_0" },
    thumb: "view-godel-self",
  },
  {
    caseId: "neutron-star",
    title: "On the ground",
    blurb:
      "30 m up, where you would weigh hundreds of billions of times as much as on Earth. Light bends down over the horizon, so it is almost twice as far away as it would be without gravity.",
    params: { fov: "90", at: "p1_12.52_0_0_1_0_0_0_0.1_-1_0_0_0_0" },
    thumb: "view-star-ground",
  },
  {
    caseId: "neutron-star",
    title: "The Earth as a neutron star",
    blurb:
      "The map that Robert Nemiroff used in 1993: Africa in front, and the Pacific round the back comes into view at the edge.",
    params: { paint: "earth", slowMotion: "50" },
    thumb: "view-star-earth",
  },
  {
    caseId: "neutron-star",
    title: "Smaller than any real one",
    blurb:
      "2.3 suns in a ball 16 km across. Light can go round it, so you see the whole surface at once and then again at the edge, mirrored.",
    params: { radius: "8", mass: "2.3", at: "p1_30_0_8_0_0_1_1_0_0.267_1_0_0_0" },
    thumb: "view-star-small",
  },
  {
    caseId: "waves",
    title: "Nine minutes before the merger",
    blurb:
      "Level with the orbit and zoomed in, with time standing still. Each hole also shows a thin second image of the other, bent round its edge.",
    params: {
      fov: "25",
      telescope: "0",
      timeScale: "0",
      at: "p1_0_-0.5_0_0_0_1_0_-1_0_-110",
    },
    thumb: "view-wave-side",
  },
  {
    caseId: "waves",
    title: "From above, where the wave is strongest",
    blurb: "Every star beside the holes runs in a circle, 17 arcminutes across at the merger.",
    params: { tilt: "0", at: "p1_0_0_0.5_0_1_0_0_0_1_-20" },
    thumb: "view-wave-above",
  },
  {
    caseId: "waves",
    title: "What the wave leaves behind",
    blurb:
      "Level with the orbit, five minutes after the merger. The stars are at rest again, but not where they were.",
    params: { tilt: "90", at: "p1_0_-0.5_0_0_0_1_0_-1_0_62" },
    thumb: "view-wave-after",
  },
  {
    caseId: "wormhole",
    title: "Past the planet at 0.99 c",
    blurb:
      "You coast in slow motion. The planet stays a dot for long, then grows at once, and still seems ahead when it is already behind you.",
    params: {
      flight: "real",
      timeScale: "0.2",
      objectDistance: "30",
      at: "p1_-12_0.9547_0.2815_0.09628_-0.2821_0.9594_-0.008128_-0.09466_-0.0194_0.9953_0.9547_0.2815_0.09628_0_0_-7.018",
    },
    thumb: "view-planet-fly-by",
  },
  {
    caseId: "wormhole",
    title: "Through, and past the planet",
    blurb:
      "Engine off, straight through the middle at 0.9 c. The planet waits as a bright dot in the other universe.",
    params: {
      flight: "real",
      timeScale: "0.5",
      at: flights.PAST_THE_PLANET,
    },
    thumb: "view-wormhole-planet",
  },
  {
    caseId: "wormhole",
    title: "Flung back",
    blurb:
      "Aimed 1 % too far out. You go nearly once round the throat, see the other universe from close by, and come back home.",
    params: {
      flight: "real",
      at: flights.FLUNG_BACK,
    },
    thumb: "view-wormhole-swing",
  },
  {
    caseId: "wormhole",
    title: "Only just through",
    blurb:
      "The same flight, aimed 0.6° further in. Once round the throat, and this time you come out on the other side.",
    params: {
      flight: "real",
      at: flights.JUST_THROUGH,
    },
    thumb: "view-wormhole-through",
  },
  {
    caseId: "wormhole",
    title: "Looking back",
    blurb:
      "Backwards through the throat at 0.2 c, with a longer exposure. The sky you came from closes to a ball, then the planet slides past.",
    params: {
      flight: "real",
      timeScale: "3",
      exposure: "3",
      at: flights.LOOKING_BACK,
    },
    thumb: "view-wormhole-back",
  },
  {
    caseId: "wormhole",
    title: "Corkscrew through a long throat",
    blurb:
      "A tunnel ten times as long as its radius, entered at a slant. Each ring shows the whole other universe once more.",
    params: {
      flight: "real",
      length: "5",
      at: flights.CORKSCREW,
    },
    thumb: "view-wormhole-corkscrew",
  },
  {
    caseId: "wormhole",
    title: "Long throat: the planet as rings",
    blurb:
      "The planet lies straight ahead, a ball in the middle. The rings round it are the planet too, by light that came round the tunnel. Then you fly out and past it.",
    params: {
      flight: "real",
      length: "5",
      timeScale: "1.3",
      objectSize: "2",
      at: flights.PLANET_AS_RINGS,
    },
    thumb: "view-throat-rings",
  },
  {
    caseId: "wormhole",
    title: "Long throat: four times round",
    blurb:
      "Aimed close to the rim, you wind round the tunnel more than four times before it lets you out.",
    params: {
      flight: "real",
      length: "5",
      at: flights.FOUR_TIMES_ROUND,
    },
    thumb: "view-throat-four",
  },
  {
    caseId: "wormhole",
    title: "Long throat: eyes on the exit",
    blurb:
      "You wind round the tunnel but look down its length. The planet's images wander from ring to ring.",
    params: {
      flight: "real",
      length: "5",
      at: flights.EYES_ON_THE_EXIT,
    },
    thumb: "view-throat-exit",
  },
  {
    caseId: "wormhole",
    title: "Long throat: both skies ahead",
    blurb:
      "At 0.97 c in slow motion, the rings of the sky behind you move to the front, round those of the sky you fly to.",
    params: {
      flight: "real",
      length: "5",
      timeScale: "0.3",
      at: flights.BOTH_AHEAD,
    },
    thumb: "view-throat-both",
  },
];
