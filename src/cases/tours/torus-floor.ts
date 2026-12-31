import type { Tour } from "../../shell/case";
import * as places from "../places";

export const endlessFloor: Tour = {
  id: "endless-floor",
  thumb: "tour-endless-floor",
  title: "Once round the endless floor",
  blurb: "Walk off one edge and in at the other, meet your own back, and come home mirrored.",
  caseId: "torus-floor",
  params: { space: "three-torus", walkSpeed: "3", size: "16", crowd: "8" },
  steps: [
    {
      caption:
        "This whole universe is 16 m wide. What looks like many floors is one floor, seen again and again. The gaps show where its edges are glued.",
      seconds: 6,
      look: [0.15, 0, 0],
      more: {
        concept: "Fundamental polygon",
        text: "To describe a closed surface, cut it open and lay it flat. Then mark which edges belong together: edges with the same arrow are one and the same edge. The coloured arrows on this floor are such marks.",
        doc: "closed-universes.md#the-endless-floor",
      },
    },
    {
      caption:
        "We walk straight on. After 16 m we are back where we began, with the same people round us.",
      seconds: 8,
      move: [0, 0, 1],
      more: {
        concept: "Closed, without an edge",
        text: "Finite does not mean that there is a boundary. A floor of 256 m² without an edge would need no fence. Our own universe may be finite in this way. If so, the shortest way round it is too long for us to have noticed.",
        doc: "articles/quotient.md#does-our-universe-do-this",
      },
    },
    {
      caption:
        "Up there is the floor again, from below. Up is glued to down as well, so you could fly up and arrive on this floor.",
      seconds: 6,
      look: [0, 0.1, 0],
    },
    {
      caption:
        "Through your own eyes, in a universe of only 8 m. The person ahead is you. They walk when you walk, and you can never catch up.",
      knobs: { size: 8, view: "eye", crowd: 0, fog: 0 },
      tween: 0,
      seconds: 9,
      move: [0, 0, 0.4],
    },
    {
      caption:
        "Another universe, from below. Here the next floor up is turned by half a turn: compare the letters.",
      at: places.TURNED_FLOORS,
      knobs: { space: "half-turn", size: 16, view: "third", fog: 0.01 },
      seconds: 8,
      more: {
        concept: "Holonomy",
        text: "Carry an arrow once round a closed way without ever turning it. In the 3-torus it comes back as it was. Here, after a trip upwards, it points the other way, though nobody turned it and space is flat everywhere.",
      },
    },
    {
      caption:
        "And one with a mirror in it. We walk across the red edge, which is glued the wrong way round.",
      knobs: { space: "mirror-flip", crowd: 4 },
      until: "mirrored",
      seconds: 20,
      move: [0, 0, 0.5],
      more: {
        concept: "Klein bottle",
        text: "The glass models of it look odd, because in ordinary space this surface has to pass through itself. In a universe of its own it needs no such trick. It is just a flat floor, with one pair of edges glued the wrong way round.",
        doc: "closed-universes.md#the-endless-floor",
      },
    },
    {
      caption:
        "That was it. You are your own mirror image now, so the letters overhead read the other way round for you. You felt nothing.",
      seconds: 7,
      look: [0.2, 0.05, 0],
      more: {
        concept: "Orientability",
        text: "Did you change, or did the world? Nobody can say. There is only your handedness compared with that of others, and it depends on the way that you took to meet them. Two people who went different ways could both be sure that the other one is mirrored.",
        doc: "concepts.md#space",
      },
    },
    {
      caption:
        "Walk round once more, and you are the right way round again. F takes you up to the next floor.",
    },
  ],
};
