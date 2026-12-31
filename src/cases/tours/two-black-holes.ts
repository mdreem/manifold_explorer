import type { Tour } from "../../shell/case";
import * as places from "../places";

export const twoBlackHoles: Tour = {
  id: "two-black-holes",
  thumb: "tour-two-black-holes",
  title: "Two black holes",
  blurb: "Bring two holes together and find shadows beside their shadows, without end.",
  caseId: "two-black-holes",
  params: { apart: "10" },
  steps: [
    {
      caption:
        "Two black holes, far apart. Each has a round shadow: light aimed there falls in and never gets to us.",
      more: {
        concept: "Shadow",
        text: "From far away the shadow of such a hole has a radius of 4 M. It is not the hole itself. It is the set of all directions in which light would have ended up in the hole.",
        doc: "two-black-holes.md",
      },
    },
    {
      caption:
        "They come closer. Thin dark eyebrows grow beside the shadows: there, light would have to go round one hole and into the other.",
      more: {
        concept: "Lensing twice",
        text: "Light that passes the left hole on its outer side is bent round it. If it is bent just enough, it runs into the right hole. So next to the left shadow there is a thin, bent picture of the right one.",
        doc: "two-black-holes.md#things-to-look-for",
      },
      knobs: { apart: 2 },
      tween: 7,
      seconds: 8,
    },
    {
      caption:
        "Coloured by hole: blue is what falls into the left one, orange into the right one. The eyebrow on the left belongs to the right hole.",
      knobs: { paint: true },
    },
    {
      caption: "We turn to the left edge.",
      seconds: 3,
      look: [-0.1493, 0, 0],
    },
    {
      caption:
        "And zoom in. Outside the orange eyebrow is a thin blue one, whose light would go round both holes first.",
      knobs: { zoom: 12 },
      tween: 6,
      seconds: 7,
    },
    {
      caption:
        "Outside that is an orange one again, and so on for ever. Such an edge is a fractal, and the light near it is chaotic.",
      more: {
        concept: "Chaotic scattering",
        text: "Write down the holes that a ray passes, one after the other: left, right, right, left … For each such list there is a ray, and so there are endlessly many shadows. The tiniest change of aim leads to another list. With one hole a formula tells where light goes. With two there is none.",
        doc: "concepts.md#gravity",
      },
      knobs: { zoom: 80 },
      tween: 6,
      seconds: 7,
    },
    {
      caption:
        "The same pair from the side, one hole right behind the other. Light of the far one's shadow comes round the near one on all sides, and makes a ring.",
      at: places.PAIR_RING,
      knobs: { zoom: 1 },
      seconds: 8,
      more: {
        concept: "Einstein ring",
        text: "In line, no side is preferred, so an image becomes a ring. Usually it is a ring of light from a far galaxy. Here it is a ring of darkness.",
        doc: "concepts.md#light-speed",
      },
    },
    {
      caption:
        "In the gap between them, 3 M apart. A wall of darkness on either side, and the sky squeezed into the band that is left.",
      at: places.PAIR_GAP,
      knobs: { apart: 3, fov: 100, paint: false },
      seconds: 8,
    },
    {
      caption:
        "Real holes this close would circle and merge. These hold still because both are charged, as strongly as a black hole can be. What they do to light is exact.",
      more: {
        concept: "Extremal black hole",
        text: "A hole can carry only so much charge. At the limit, two holes of the same sign repel each other exactly as strongly as gravity pulls, at any distance. Then even Einstein's equations become simple, and the answer for two holes is just the sum for each.",
        doc: "two-black-holes.md#how-it-works",
      },
      at: "p1_0_-15_1.5_0_0_0_0_0_1_0_-0.995037_0.0995037",
      knobs: { apart: 2, fov: 65 },
      seconds: 6,
    },
  ],
};
