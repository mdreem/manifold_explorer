import type { Tour } from "../../shell/case";

export const threeSpaces: Tour = {
  id: "three-spaces",
  thumb: "tour-three-spaces",
  title: "Three ways to be curved",
  blurb: "The same grid in flat, spherical and hyperbolic space, first in turn, then side by side.",
  caseId: "curvature",
  params: { kappa: "0" },
  steps: [
    {
      caption:
        "A grid of balls and rods in flat space. Neighbours are 2 m apart, and it looks as such a grid should.",
      seconds: 7,
      move: [0, 0, 0.5],
      more: {
        concept: "Constant curvature",
        text: "There are only three kinds of space that look the same everywhere and in every direction: flat (E³), spherical (S³) and hyperbolic (H³). One number, κ, tells them apart. Cosmologists measure it for our own universe. So far it is zero within the errors.",
        doc: "curved-spaces.md",
      },
    },
    {
      caption:
        "We turn the dial up. Space becomes spherical, and straight lines that set out side by side come together. Far balls look larger, and the grid bunches up.",
      knobs: { kappa: 1 },
      tween: 7,
      seconds: 9,
      more: {
        concept: "Geodesic deviation",
        text: "How do two neighbouring straight lines behave? In flat space they keep their distance, in S³ they meet, in H³ they part. This is the best way to notice curvature from inside. Gravity is the same thing in spacetime: it makes freely falling things come together.",
      },
    },
    {
      caption:
        "At κ = 1 the radius is 4 m, and a trip round space is 25 m long. We go for a short flight.",
      seconds: 8,
      move: [0.3, 0, 1],
      look: [0.08, 0, 0],
      more: {
        concept: "Excess of angles",
        text: "In S³ the angles of a triangle add up to more than 180°, and the excess is its area divided by R². In H³ they fall short by just as much. So a ruler and a protractor are enough to find out in which space you live, if the triangle is large enough.",
      },
    },
    {
      caption:
        "Back to where we began, still in S³. Pick a ball in the distance and keep an eye on it.",
      at: "p1_0.6_0.9_5_1_0_0_0_1_0_0_0_1",
      seconds: 4,
    },
    {
      caption:
        "Now through zero and down to κ = −1. Now lines spread apart. Far balls shrink quickly, and most of the picture is empty.",
      knobs: { kappa: -1 },
      tween: 9,
      seconds: 11,
      more: {
        concept: "Exponential growth of space",
        text: "A circle of radius r has the circumference 2πR sinh(r/R) in hyperbolic space. At r = 4 R that is nearly seven times as much as in flat space. The far balls are no further from the middle than before. There is just much more space between them.",
        doc: "curved-spaces.md#the-curvature-dial",
      },
    },
    {
      caption:
        "A flight through this one, past the middle. Balls near by swell quickly, and dwindle as quickly once you are past.",
      seconds: 9,
      move: [0, 0, 0.6],
    },
    {
      caption:
        "All three side by side, from the same place: hyperbolic, flat, spherical. Each ball is as far from the middle in all of them.",
      at: "p1_0.6_0.9_5_1_0_0_0_1_0_0_0_1",
      knobs: { layout: "compare", kappa: 0.8 },
      seconds: 8,
      more: {
        concept: "Exponential map",
        text: "A rule to carry a drawing from flat space into a curved one: go in the same direction, for the same distance. That is how the grid is laid out in each of the three. Distances from the middle stay as they are, and all others change.",
        doc: "concepts.md#space",
      },
    },
    {
      caption:
        "One flight in all three. We set out together, and soon the three views no longer agree on where things are.",
      seconds: 9,
      move: [0.15, 0, 0.4],
    },
    {
      caption: "Your turn: drag the dial slowly through zero, looking at a single far ball.",
      at: "p1_0.6_0.9_5_1_0_0_0_1_0_0_0_1",
      knobs: { layout: "one", kappa: 0 },
    },
  ],
};
