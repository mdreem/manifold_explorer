import type { Tour } from "../../shell/case";
import * as places from "../places";

export const ownPast: Tour = {
  id: "own-past",
  thumb: "tour-own-past",
  title: "A walk into the past",
  blurb: "Set a universe turning, then meet someone who is back before they left.",
  caseId: "godel",
  params: { rotation: "0", traveller: "0", earth: "still", earthAt: "0.45" },
  steps: [
    {
      caption:
        "A garden in ordinary flat space. All tiles are equally large, and light goes straight.",
    },
    {
      caption:
        "Now all matter begins to turn, as in the universe that Kurt Gödel found in 1949. Light bends into circles, and the floor winds up around you.",
      more: {
        concept: "Gödel's universe",
        text: "A solution of Einstein's equations, found by the logician Kurt Gödel as a present for Einstein's 70th birthday. All matter turns, everywhere alike, and there is no middle. Our own universe does not turn like this, as far as anyone can measure.",
        doc: "godel.md",
      },
      knobs: { rotation: 4 },
      tween: 9,
      seconds: 11,
    },
    {
      caption:
        "You see only 10 m far now. What looks like more floor behind that is the same floor again. The red and dark band at the horizon is you, seen from behind.",
      more: {
        concept: "Magnetic geodesic",
        text: "The rotation acts on light as a magnet does on an electron: it makes it go in circles. So no light from more than one circle's width away ever gets to you, and your own light comes back to you from behind.",
        doc: "concepts.md#gravity",
      },
      seconds: 6,
    },
    {
      caption:
        "Someone waits here to go on a trip. The clock over their head shows their own seconds.",
      more: {
        concept: "Holonomy of clocks",
        text: "Set your clock by your neighbour's, who sets theirs by the next one, and so on round a loop. At the end the last clock does not agree with the first. The larger the loop, the larger the gap. Once the gap is longer than the walk takes, you arrive before you left.",
        doc: "concepts.md#gravity",
      },
      knobs: { traveller: true },
      until: "twice",
      seconds: 16,
    },
    {
      caption:
        "They are back already, from the left, and have not left yet! The older one's clock is over a minute ahead: that is how long the loop took them.",
      more: {
        concept: "Closed timelike curve",
        text: "A way that is slower than light all along and yet ends in its own past. General relativity does not forbid it. Many physicists expect that some other law does. Stephen Hawking called that the chronology protection conjecture.",
        doc: "concepts.md#gravity",
      },
      seconds: 7,
    },
    {
      caption:
        "Now the younger one sets off to the right, on the loop that ends where you just saw. Past the edge of sight it leads into the past, though they never go faster than light.",
      more: {
        concept: "Consistent story",
        text: "Can the older one stop the younger one? Then they would never have come. Only stories without a contradiction fit on such a loop. Here the older one stands aside, and later everything happens as it already has.",
        doc: "godel.md#exact-and-estimated",
      },
      seconds: 7,
    },
    {
      caption:
        "Under a column of lanterns, looking up. Each is a ball with rings round it: its light also got here after one turn, two turns, and more.",
      at: places.GODEL_LANTERNS,
      knobs: { fov: 110 },
      seconds: 9,
    },
    {
      caption:
        "The Earth close to the edge of sight. You see its front, and next to it its far side, mirrored. A little further out, the two merge and are gone.",
      at: places.GODEL_EARTH,
      knobs: { earthAt: 0.93, fov: 60, traveller: false },
      seconds: 8,
      more: {
        concept: "Caustic",
        text: "The edge of sight is where neighbouring light rays cross. On such a line images merge in pairs and vanish. The bright line in a coffee cup is one too.",
        doc: "concepts.md#gravity",
      },
    },
    {
      caption: "Your turn: bring the traveller back, or move the Earth out past the edge.",
    },
  ],
};
