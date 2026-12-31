import type { Tour } from "../../shell/case";
import * as flights from "../wormhole/flights";

export const throughTheWormhole: Tour = {
  id: "through-the-wormhole",
  thumb: "tour-through-the-wormhole",
  title: "Through the wormhole",
  blurb: "Fly through a throat into another universe and look back.",
  caseId: "wormhole",
  params: { speed: "1.5" },
  steps: [
    {
      caption:
        "Ahead is a wormhole's throat. The disc you see through it is the other universe, with its warmer sky, lensed by the throat.",
      more: {
        concept: "Throat",
        text: "A door in a wall is a flat opening. A door in space is a ball: you can enter it from any side. Walk towards its middle, and the spheres around that middle get smaller up to the throat, and then larger again. They never shrink to a point, because behind the throat is another space.",
        doc: "wormhole.md#how-it-works",
      },
    },
    {
      caption:
        "With a chequered sky on each side you see it better. All of the other sky fits into that ball. Towards its edge the squares crowd without end.",
      knobs: { sky: "grid" },
      seconds: 9,
      more: {
        concept: "Unstable light orbit",
        text: "Light aimed at just the edge of the throat would circle it for ever. Aimed a little closer it goes round a few times and then through, a little further out it turns back. So close to the edge you see both skies again and again, each time squeezed into a thinner ring.",
        doc: "concepts.md#light-speed",
      },
    },
    {
      caption:
        "We fly straight in. On the map at the bottom left, the dot slides down the throat's funnel.",
      knobs: { sky: "stars" },
      until: "through",
      move: [0, 0, 1],
      more: {
        concept: "Embedding diagram",
        text: "The funnel on the map shows a slice through space, bent so that lengths along it are right, apart from the height, which is squeezed to fit on the map. Only the surface is real. The space inside and outside the funnel means nothing, and nothing falls down there: it is not a picture of gravity.",
        doc: "wormhole.md",
      },
    },
    {
      caption: "We are through. We turn round, and look back at the universe that we came from.",
      seconds: 4,
      look: [Math.PI / 4, 0, 0],
      more: {
        concept: "Exotic matter",
        text: "Light rays that enter a wormhole side by side come closer, and leave it spreading apart. Ordinary gravity can only pull them together. To spread them takes matter with negative energy density. Nobody knows how to get it in such amounts, so this world is a what-if with exact light paths.",
        doc: "wormhole.md#exact-and-estimated",
      },
    },
    {
      caption:
        "Backing away, all of home shrinks to a disc in the throat. On the map the dot is now on the lower sheet: the other universe.",
      seconds: 6,
      move: [0, 0, -0.35],
    },
    {
      caption:
        "Nothing pulled at us on the way. Clocks run alike everywhere here, so a ship at rest stays at rest. The next tour uses that and flies with its engine off.",
      more: {
        concept: "Curved space without gravity",
        text: "What we call gravity on the Earth is almost entirely about time: clocks run a little slower further down, and that is why things fall. In this wormhole only space is curved. It bends the way of things that move, but does not set anything in motion.",
        doc: "wormhole.md#how-it-works",
      },
    },
  ],
};

export const fiveFlights: Tour = {
  id: "wormhole-flights",
  thumb: "tour-wormhole-flights",
  title: "Five flights through a wormhole",
  blurb:
    "Engine off: straight through, flung back, only just through, a corkscrew and looking back.",
  caseId: "wormhole",
  params: { flight: "real" },
  steps: [
    {
      caption:
        "Five flights with the engine off: only the aim differs. First straight at the middle, at 0.9 c, in slow motion.",
      more: {
        concept: "Coasting",
        text: "With the engine off, the ship follows the straightest line that space offers. So the aim at the start decides everything, and the whole flight is known before it begins.",
        doc: "wormhole.md#how-it-works",
      },
      at: flights.PAST_THE_PLANET,
      knobs: { timeScale: 0.5 },
      until: "through",
    },
    {
      caption:
        "The bright dot is a planet. Your speed squeezes the view forward, so when it looks large and still ahead, you are already passing it.",
      seconds: 15,
    },
    {
      caption:
        "Now at 0.6 c, aimed 1 % outside the throat's radius. Watch the map: the ship goes nearly once round the throat, and is flung back.",
      more: {
        concept: "Impact parameter",
        text: "How far beside the middle the ship would pass if space were flat. This number never changes on the way, for the same reason that a skater's spin is kept. Below the throat's radius the ship gets through, above it the ship is flung back.",
        doc: "articles/constants-of-motion.md",
      },
      at: flights.FLUNG_BACK,
      knobs: { timeScale: 1 },
      until: "swung",
    },
    {
      caption:
        "The same start, aimed 0.6° further in. Round the throat again, but this time it lets us through.",
      at: flights.JUST_THROUGH,
      until: "through",
    },
    {
      caption:
        "Between the two lies an aim that would circle for ever, like a pencil on its tip. The way is the same at any speed, because nothing pulls on the ship.",
      more: {
        concept: "Unstable orbit",
        text: "The slightest error grows with each turn. So from almost the same start come quite different ends. Around a black hole there is such an orbit for light, and it draws the edge of the shadow.",
        doc: "concepts.md#light-speed",
      },
      seconds: 9,
    },
    {
      caption:
        "A throat ten times as long as its radius, entered at a slant. We wind through it like a corkscrew. Each ring is the whole other universe once more.",
      at: flights.CORKSCREW,
      knobs: { length: 5 },
      until: "through",
    },
    {
      caption:
        "Half way. The light of each ring went half a turn further round the tunnel than that of the ring before, so the planet shows up again and again.",
      seconds: 13,
    },
    {
      caption: "Last, slowly and backwards, with a longer exposure. The sky ahead of you is home.",
      more: {
        concept: "Aberration",
        text: "At 0.2 c the view is squeezed forward only a little, so this is nearly what somebody at rest would see. At 0.9 c home would have been spread over most of the sky behind us, dark and red.",
        doc: "articles/aberration.md",
      },
      at: flights.LOOKING_BACK,
      knobs: { length: 0.5, timeScale: 3, exposure: 3 },
      until: "through",
    },
    {
      caption:
        "Home closes to a ball behind us: the whole universe we came from, seen through the throat. In a moment the planet slides past.",
    },
  ],
};

export const longThroat: Tour = {
  id: "long-throat",
  thumb: "tour-long-throat",
  title: "Down a long wormhole",
  blurb: "Five flights through a tunnel where light goes round and round before it reaches you.",
  caseId: "wormhole",
  params: { flight: "real", length: "5" },
  steps: [
    {
      caption:
        "This throat is ten times as long as its radius. We coast down the middle at 0.5 c, and the small ball straight ahead is a planet beyond the far end.",
      at: flights.PLANET_AS_RINGS,
      knobs: { timeScale: 1.3, objectSize: 2 },
      until: "through",
    },
    {
      caption:
        "The bright rings are the same planet, Einstein rings. Their light went once round the tunnel, twice, and so on, and comes from all sides because we are in line with it.",
      more: {
        concept: "Einstein ring",
        text: "If something is exactly behind what bends its light, no side is preferred, so the light comes from all sides at once. Around galaxies astronomers have photographed many such rings. Here a tunnel does the bending, and once is not enough for it.",
        doc: "concepts.md#light-speed",
      },
      seconds: 9,
    },
    {
      caption:
        "Outside the tunnel nothing leads light round any more. The rings are gone, and what is left is the planet itself.",
      seconds: 12,
    },
    {
      caption:
        "Now at a slant. Inside, the tunnel is the same everywhere: equal spheres in a row, a space called S²×R. We wind through it about one and a half times.",
      more: {
        concept: "S²×R",
        text: "A sphere in two directions, straight on in the third. It is one of the eight geometries from which all closed three-dimensional spaces can be built. On a cylinder the straightest lines are corkscrews, and here they are too.",
        doc: "concepts.md#light-speed",
      },
      at: flights.CORKSCREW,
      knobs: { timeScale: 1, objectSize: 1.5 },
      until: "through",
    },
    {
      caption:
        "Aimed closer to the rim, we wind round more than four times. In the short throat of before, the same aim gives about one turn.",
      at: flights.FOUR_TIMES_ROUND,
      until: "through",
    },
    {
      caption:
        "The blue arcs on the right are home, the brown ones on the left the other universe. Light of both skies winds round the tunnel as we do.",
      seconds: 9,
    },
    {
      caption:
        "Winding again, but now we look down the tunnel instead of along our way. The planet's images wander from ring to ring.",
      at: flights.EYES_ON_THE_EXIT,
      until: "through",
    },
    {
      caption:
        "Every half turn we have the planet right in front of us or right opposite, and some of its images stretch into arcs.",
      seconds: 11,
    },
    {
      caption:
        "Last, straight through at 0.97 c, in slow motion. Speed squeezes the view forward, and the blue rings of home, which is behind us, move to the front.",
      more: {
        concept: "Aberration",
        text: "Fast observers see everything pushed towards their way ahead. At 0.97 c, what lies 140° from straight ahead for somebody at rest shows up at 37°. So most of the sky behind us has moved to the front.",
        doc: "articles/aberration.md",
      },
      at: flights.BOTH_AHEAD,
      knobs: { timeScale: 0.3 },
      until: "through",
    },
    {
      caption:
        "Both skies are ahead now, one round the other, but we only fly to the one in the middle. Keep looking: the planet comes up soon.",
    },
  ],
};
