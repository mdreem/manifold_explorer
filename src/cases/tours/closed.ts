import type { Tour } from "../../shell/case";

export const everyFigureIsYou: Tour = {
  id: "every-figure-is-you",
  thumb: "tour-every-figure-is-you",
  title: "Every figure is you",
  blurb: "In a closed universe, light comes back to you through the glued walls.",
  caseId: "closed",
  params: { space: "three-torus" },
  steps: [
    {
      caption:
        "This universe is one cube whose opposite faces are glued. Light that leaves through a face comes back in through the other.",
      more: {
        concept: "3-torus",
        text: "In some old computer games you leave the screen on the right and come back on the left. That is a torus. Here the same holds for all three directions. No wall is really there: the frame only shows where we cut the space open to describe it.",
        doc: "closed-universes.md",
      },
    },
    {
      caption:
        "So the space looks like an endless lattice of cubes, and the figure in each one is you, seen from further and further away.",
      seconds: 6,
      look: [0.3, 0, 0],
      more: {
        concept: "Quotient",
        text: "The endless lattice and the single cube are two descriptions of one thing. Call all points that are a whole number of cubes apart the same point, and the endless space becomes the cube. The endless one is its universal cover, and it is what your eyes show you.",
        doc: "articles/quotient.md",
      },
    },
    {
      caption:
        "We fly into a wall: we will come back in through the opposite one. The figures move exactly as we do.",
      until: "wall",
      move: [0, 0, 0.2],
    },
    {
      caption: "Now the half-turn space: every other copy is rotated, because the gluing twists.",
      knobs: { space: "half-turn" },
      seconds: 7,
      look: [0.25, 0, 0],
      more: {
        concept: "Gluing",
        text: "Up close this universe is the same as the last one: flat, and nothing to feel at the walls. Only the way its faces are glued differs. General relativity says how matter curves space, but not how space is connected. That has to be found by looking.",
        doc: "articles/quotient.md#does-our-universe-do-this",
      },
    },
    {
      caption:
        "With a mirror in the gluing, every other copy is left-handed. Fly once round, and you are your own mirror image.",
      knobs: { space: "mirror-flip" },
      seconds: 8,
      look: [0.25, 0, 0],
      more: {
        concept: "Orientability",
        text: "In such a space there is no lasting difference between left and right. A left glove that is sent round comes back as a right one. From close by nobody can tell, because at each single place left and right are as different as ever.",
        doc: "concepts.md#space",
      },
    },
    {
      caption:
        "Curved spaces close up as well. This one is a dodecahedron: 12 walls, each glued to the opposite one after a tenth of a turn. We fly through one.",
      knobs: { space: "poincare" },
      seconds: 25,
      until: "wall",
      move: [0, 0, 0.2],
      more: {
        concept: "Poincaré dodecahedral space",
        text: "It is S³ cut into 120 equal rooms, all of them the same one. So there are only 120 copies of you, and not endlessly many. In flat space a dodecahedron would not do: its corners are too narrow to close up round an edge.",
        doc: "closed-universes.md",
      },
    },
    {
      caption:
        "The same solid, glued after three tenths of a turn. Now the corners fit only in hyperbolic space, and the copies shrink fast.",
      knobs: { space: "seifert-weber" },
      seconds: 9,
      look: [0.2, 0, 0],
      more: {
        concept: "Shape decides geometry",
        text: "In this gluing five dodecahedra meet round each edge, so each may only have a corner of 72°. Flat ones have 117°. Large dodecahedra in hyperbolic space have narrower corners, and at one size it is just right. Nobody chose the curvature. The gluing did.",
        doc: "closed-universes.md",
      },
    },
    {
      caption:
        "Last, a room whose 12 walls are mirrors at right angles. A mirror lets nobody through, so this is no closed space, but it looks like one.",
      knobs: { space: "right-angled" },
      seconds: 9,
      look: [0.2, 0, 0],
      more: {
        concept: "Orbifold",
        text: "Divide a space by its mirrors, and places on a mirror are special: they have only one side. Such a thing is called an orbifold. A kaleidoscope is a flat one.",
        doc: "concepts.md#space",
      },
    },
    {
      caption:
        "Your turn: choose a space in the panel and try to find out how its walls are glued, only by looking at your copies.",
    },
  ],
};
