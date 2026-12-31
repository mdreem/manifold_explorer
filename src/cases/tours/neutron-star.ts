import type { Tour } from "../../shell/case";

export const roundANeutronStar: Tour = {
  id: "round-a-neutron-star",
  thumb: "tour-round-a-neutron-star",
  title: "Round a neutron star",
  blurb: "See its far side from the front, ride an orbit, then stand on the ground.",
  caseId: "neutron-star",
  params: { bending: "0", slowMotion: "0" },
  steps: [
    {
      caption:
        "A ball 25 km across with the mass of two suns. The net on it is painted on. This is how it would look if light went straight: you see less than half of it.",
      more: {
        concept: "Neutron star",
        text: "What is left when a heavy star's core collapses. A teaspoon of it weighs billions of tonnes. With much more mass it would become a black hole. Size, mass and hot spots here are those measured for a real one, PSR J0740+6620.",
        doc: "neutron-star.md",
      },
    },
    {
      caption:
        "Now light bends as it really does. The star looks larger, and ground from round the back comes into view all along its edge.",
      more: {
        concept: "Compactness",
        text: "GM/(c²R) says how close something is to being a black hole, which has ½. The Earth has less than a billionth, this star about a quarter. This number alone decides how much of the far side you see: from here 81 % of the whole star.",
        doc: "concepts.md#gravity",
      },
      knobs: { bending: true },
      seconds: 6,
    },
    {
      caption:
        "With a map of the Earth painted on it is easier to read. Africa is in front, and the Pacific, which is round the back, shows up along the edge.",
      knobs: { paint: "earth" },
      seconds: 8,
    },
    {
      caption:
        "What if it was smaller still? At a radius of 8 km you see the whole ground at once, and at the edge it begins again.",
      knobs: { radius: 8 },
      tween: 5,
      seconds: 9,
      more: {
        concept: "Light ring",
        text: "At 3 GM/c², here 9.2 km, light can go round in a circle. A star that is smaller than this shows every place more than once, by light that went round it. As far as we know there is no such star: matter would not hold it up.",
        doc: "concepts.md#gravity",
      },
    },
    {
      caption: "Back to its real size, and the net again.",
      knobs: { radius: 12.49, paint: "grid" },
      tween: 3,
      seconds: 4,
    },
    {
      caption:
        "It turns 347 times per second, here slowed down 10,000 times. The bright spots are hot ground at a million degrees. At least one of them is always in sight.",
      more: {
        concept: "Pulse-profile modelling",
        text: "Without bending, a spot would be gone for half of each turn. The more a star bends light, the shorter it is gone and the less it fades. So the flicker of X-rays tells how large and heavy a star is, and from that follows how matter behaves at such a density. A telescope on the space station does this.",
        doc: "concepts.md#gravity",
      },
      knobs: { slowMotion: 100 },
      tween: 1,
      seconds: 14,
    },
    {
      caption: "Closer, and into a free orbit, which here takes about a third of light speed.",
      more: {
        concept: "Orbital speed",
        text: "The Earth goes round the Sun at a ten-thousandth of the speed of light, and the space station round the Earth at a forty-thousandth. Below a certain distance from this star, 18 km from its centre, orbits are no longer stable.",
        doc: "neutron-star.md#things-to-look-for",
      },
      knobs: { ride: "orbit" },
      tween: 0,
      seconds: 12,
      until: "orbit",
      move: [0, 0, 0.3],
    },
    {
      caption: "The stars ahead bunch up and turn bluer, because now you really are that fast.",
      more: {
        concept: "Aberration",
        text: "The orbit's own speed does this, not gravity. Hover at the same place and the stars go back to where they were.",
        doc: "articles/aberration.md",
      },
      seconds: 7,
      look: [-0.08, 0, 0],
    },
    {
      caption: "Out of the orbit again, and straight down.",
      // The orbit has turned the view away from the star.
      at: "p1_47.5528_0_15.4508_-0.309017_0_0.951057_0.951057_0_0.309017_2.2_0_0_0",
      knobs: { ride: "hover", slowMotion: 0 },
      seconds: 15,
      until: "land",
      move: [0, 0, 1],
    },
    {
      caption:
        "The ground. Light bends down over the horizon, so you see almost twice as far as on a ball of this size without gravity.",
      more: {
        concept: "Horizon",
        text: "On a ball without gravity you see as far as a straight line that touches the ground. Here that line itself bends down and follows the ground for a while. From 25 m up you see 7.0° round the star, instead of 3.6°.",
        doc: "neutron-star.md#things-to-look-for",
      },
      seconds: 5,
      look: [0, 0.3, 0],
    },
  ],
};
