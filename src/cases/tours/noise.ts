import type { Tour } from "../../shell/case";

export const lumpySpace: Tour = {
  id: "lumpy-space",
  thumb: "tour-lumpy-space",
  title: "Lumpy space",
  blurb: "Fill space with random gravity: arcs, an Earth in pieces, then bright lines on a wall.",
  caseId: "noise",
  params: { strength: "-6" },
  steps: [
    {
      caption: "Flat space, with the Earth in front of far galaxies. Light goes straight.",
    },
    {
      caption:
        "Now space gets dips and bumps, more and more. At first you see nothing: up to here it is as lumpy as real space is around clusters of galaxies.",
      more: {
        concept: "Weak lensing",
        text: "Dark matter shows itself only by its gravity. It stretches the galaxies behind it by about 1 %. In a single one nobody can tell, but from the average of millions astronomers draw maps of the dark matter.",
        doc: "concepts.md#gravity",
      },
      knobs: { strength: -5 },
      tween: 6,
      seconds: 7,
    },
    {
      caption:
        "A thousand times deeper than that, galaxies are drawn out into arcs and the Earth loses its shape. Dips act as magnifying glasses, bumps make things smaller.",
      more: {
        concept: "Random field",
        text: "Each lump is random, but the average depth and size are fixed. Our universe began like that: tiny random differences in density, from which all galaxies grew. Pattern 1 to 100 in the panel are different draws of the same lottery.",
        doc: "noisy-space.md#how-it-works",
      },
      knobs: { strength: -2 },
      tween: 8,
      seconds: 9,
    },
    {
      caption:
        "Deeper still, light from one place gets here by several ways. Each way shows another image of the Earth.",
      more: {
        concept: "Strong lensing",
        text: "New images always come in pairs, and one of the two is mirrored. So the number of images of one point is odd, if nothing is hidden. The sky has examples: one quasar that is seen four times round a galaxy.",
        doc: "concepts.md#gravity",
      },
      knobs: { strength: -1.5 },
      tween: 5,
      seconds: 8,
    },
    {
      caption:
        "The same with small lumps on top: glass turns into frosted glass. No known matter could do this. It is a what-if.",
      knobs: { strength: -2, fine: 0.4 },
      tween: 4,
      seconds: 7,
    },
    {
      caption:
        "Now a wall in the sun behind the noise. Your turn: fly round to see the light on it. The map shows the sunlight on its way.",
      more: {
        concept: "Caustic",
        text: "The bright lines on the bottom of a swimming pool. Waves bend sunlight, neighbouring rays cross, and where they do it is brightest. In lumpy space gravity does what the water does there.",
        doc: "concepts.md#gravity",
      },
      knobs: { fine: 0, behind: "wall", distance: 22 },
      tween: 2,
      seconds: 6,
    },
  ],
};
