import type { Tour } from "../../shell/case";
import * as places from "../places";

export const twoHolesMerge: Tour = {
  id: "two-holes-merge",
  thumb: "tour-two-holes-merge",
  title: "Two holes merge",
  blurb: "Watch a gravitational wave sway the stars, peak, and leave a mark.",
  caseId: "waves",
  params: { turns: "1", timeScale: "0", telescope: "0" },
  steps: [
    {
      caption:
        "Two black holes, each as heavy as half a million suns. You are half as far away as the Earth is from the Sun. Time stands still. They have one more turn round each other to go.",
      more: {
        concept: "Supermassive binary",
        text: "Most large galaxies have a hole like these in the middle. When two galaxies merge, their holes should find each other as well. The space observatory LISA is being built to hear such mergers.",
        doc: "gravitational-wave.md",
      },
    },
    {
      caption:
        "The round window is a telescope that looks at stars beside the holes. Now time runs, five times as fast as it would. The wave makes every star go round a small loop. The yellow bar is a third of the full Moon.",
      more: {
        concept: "Gravitational wave",
        text: "A ripple in the shape of space that travels at the speed of light. It stretches one direction while it squeezes the other, and then the other way round. On the Earth such waves change lengths by one part in 10²¹. Here, close by, it is about a third of a percent.",
        doc: "gravitational-wave.md#how-it-works",
      },
      knobs: { telescope: true, timeScale: 5 },
      tween: 0,
      seconds: 12,
    },
    {
      caption: "The holes lose energy to the wave, so they get closer and faster. The loops grow.",
      more: {
        concept: "Chirp",
        text: "As the pair comes closer it goes round faster, and the wave gets stronger and higher in pitch. Turned into sound it is a chirp that ends abruptly. From how fast the pitch rises you can work out how heavy the holes are.",
        doc: "gravitational-wave.md#how-it-works",
      },
      knobs: { timeScale: 15 },
      tween: 1,
      seconds: 30,
      until: "merged",
    },
    {
      caption:
        "One hole now. It rings like a struck bell, and within a few waves it is quiet. A twentieth of the mass has left with the wave.",
      more: {
        concept: "Ringdown",
        text: "The new hole is misshapen at first and shakes off every bump as a wave. Its tone depends on just two numbers, mass and spin, because a black hole has no others. By listening to the tone one can test that.",
        doc: "gravitational-wave.md#how-it-works",
      },
      knobs: { timeScale: 3 },
      tween: 0,
      seconds: 12,
    },
    {
      caption: "Wait until all of the wave has gone by.",
      more: {
        concept: "Lost mass",
        text: "The holes together had a million suns. The one that is left has 48,000 less: they went off as the wave. Less mass bends light less, so once the wave is past you, all stars sink a little towards the hole.",
        doc: "gravitational-wave.md#how-it-works",
      },
      knobs: { timeScale: 30 },
      tween: 1,
      seconds: 25,
      until: "quiet",
    },
    {
      caption:
        "The stars are a little off from where they began. A small part of that lasts because of the wave itself: its memory. Most is the lost mass, and it goes on for a while.",
      more: {
        concept: "Gravitational-wave memory",
        text: "Two things that float at rest are at rest again after the wave, but at another distance. The wave's own energy does this. No detector has seen it for certain so far.",
        doc: "concepts.md#gravity",
      },
    },
    {
      caption:
        "Once more, seen from above, where the wave is strongest. There it does not swing but turns, so every star beside the holes runs in a circle.",
      at: places.WAVE_ABOVE,
      knobs: { tilt: 0, timeScale: 5 },
      seconds: 25,
      until: "merged",
      more: {
        concept: "Polarization",
        text: "A gravitational wave can stretch along + or along ×. From above you get both, a quarter of a beat apart, and that adds up to turning. Level with the orbit only + is left, half as strong. So the wave tells how the orbit is tilted.",
        doc: "gravitational-wave.md#how-it-works",
      },
    },
    {
      caption:
        "Your turn: change the tilt and the distance, press “Start again”, and watch how the paths of the stars change.",
    },
  ],
};
