import type { Tour } from "../../shell/case";

export const nilAndSol: Tour = {
  id: "nil-sol",
  thumb: "tour-nil-sol",
  title: "Twisted spaces",
  blurb: "Fly through Nil and Sol, where straight lines twist and stretch.",
  caseId: "thurston",
  params: { geom: "nil" },
  steps: [
    {
      caption:
        "This is Nil. Each cell holds one ball with three arms, red, green and blue, and the cells repeat in every direction.",
      more: {
        concept: "Thurston's eight geometries",
        text: "Every closed three-dimensional space can be cut into pieces, and each piece has one of eight geometries. Three look the same in every direction: flat, spherical and hyperbolic. Nil and Sol are two of the other five. Grigori Perelman proved it in 2003, and the Poincaré conjecture with it.",
        doc: "twisted-spaces.md",
      },
    },
    {
      caption:
        "We fly straight ahead. In Nil a level straight line stays level, but one that climbs or sinks at all winds like a screw, so the copies around you seem to twist.",
      seconds: 8,
      move: [0, 0, 1],
      more: {
        concept: "Nil",
        text: "Walk round a square on the floor: ahead, right, back, left. In flat space you are where you began. In Nil you are higher or lower, by the area of the square, as on a spiral staircase that is everywhere at once.",
        doc: "twisted-spaces.md#how-it-works",
      },
    },
    {
      caption:
        "Now we look along the blue arms. This is the one direction round which Nil looks the same on all sides. Light round it comes along screws, and so the picture winds about the middle.",
      at: "p1_0.3_-0.25_0_-1_0_0_0_1_0_0_0_-1",
      seconds: 8,
      move: [0, 0, 0.5],
    },
    {
      caption:
        "A single ball may also appear several times, or as a ring: there are several straight ways to it.",
      seconds: 8,
      move: [0, 0, 0.6],
      more: {
        concept: "Non-abelian group",
        text: "One cell to the right and then one ahead leads to another copy than one ahead and then one to the right. The order counts, as with turning a dice. In a flat 3-torus it does not.",
        doc: "twisted-spaces.md#how-it-works",
      },
    },
    {
      caption:
        "Now Sol: one direction stretches while another squeezes, so the copies smear into long streaks one way and crowd the other.",
      // Sol's own preset sizes; a cell change rebuilds the lattice, so no glide.
      knobs: { geom: "sol", cell: 1.5, ball: 0.16, arm: 0.35, fog: 0.3 },
      tween: 0,
      seconds: 8,
      move: [0, 0, 1],
      more: {
        concept: "Sol",
        text: "Go up, and everything along red gets longer and everything along green gets shorter, by the same factor. Go down, and it is the other way round. So Sol has no axis that you could turn it about by any angle. No other of the eight geometries is as uneven.",
        doc: "twisted-spaces.md#how-it-works",
      },
    },
    {
      caption:
        "Looking round. Few directions are alike: Sol only has mirrors, left–right and front–back, and a quarter turn that also swaps up and down.",
      seconds: 9,
      look: [0.35, 0, 0],
      more: {
        concept: "Shortcuts",
        text: "Between two places on one level the straight way does not stay on that level. It first goes up or down to where the distance has shrunk, crosses there, and comes back. Light does the same. That is why things on your level can appear above and below you.",
        doc: "twisted-spaces.md#how-it-works",
      },
    },
    {
      caption:
        "Your turn: fly along each arm's colour and watch how differently each direction behaves.",
    },
  ],
};
