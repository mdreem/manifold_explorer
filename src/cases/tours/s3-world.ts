import type { Tour } from "../../shell/case";
import * as places from "../places";

export const bowlFlatPlanet: Tour = {
  id: "bowl-flat-planet",
  thumb: "tour-bowl-flat-planet",
  title: "Bowl, flat, planet",
  blurb: "One ground in S³ that morphs from a bowl to a plane to a planet.",
  caseId: "s3-world",
  params: { rho: "0.3" },
  steps: [
    {
      caption:
        "People walk on the inside of a sphere of radius ρ in S³. With ρ small, the ground curves up all round you like a bowl.",
      seconds: 6,
      look: [0.25, 0, 0],
      more: {
        concept: "Sphere of radius ρ",
        text: "All points at the same distance ρ from one centre. The centre is straight above you, and the sun hangs there. Gravity points away from it. That is a choice, as S³ has no gravity of its own.",
        doc: "curved-spaces.md#a-world-inside-the-3-sphere",
      },
    },
    {
      caption: "From the air: a hollow with people, trees and houses up its walls.",
      at: "p1_1_0_1_0_0_0_0_-0.816754_0.576987_-1_0_0_0_0_0_0.576987_0.816754_0.35",
      seconds: 7,
      look: [0.2, 0, 0],
    },
    {
      caption: "Back on the ground. Watch the walls of the bowl.",
      at: "p1_0_0_0_1_1_0_0_0_0.35",
      seconds: 3,
      look: [0.25, 0, 0],
    },
    {
      caption:
        "The sphere grows to ρ = πR/2 and the bowl opens. Now geodesics on it are geodesics of S³, so the ground looks flat to the horizon.",
      knobs: { rho: 0.5 },
      tween: 4,
      seconds: 8,
      look: [0.2, 0, 0],
      more: {
        concept: "Totally geodesic surface",
        text: "A surface is flat within its space if straight lines that start along it never leave it. A plane is like that in ordinary space. In S³ the great spheres are, as great circles are on the Earth: the equator looks curved from space, but whoever walks along it never turns.",
        doc: "curved-spaces.md#a-world-inside-the-3-sphere",
      },
    },
    {
      caption:
        "Past πR/2 the same wall is the outside of a planet around the antipode: now it curves away from you.",
      seconds: 6,
      knobs: { rho: 0.7 },
      look: [0.25, 0, 0],
      more: {
        concept: "Inside and outside",
        text: "In ordinary space a sphere has a small inside and an endless outside. In S³ both sides are balls. Growing the one shrinks the other, and at πR/2 they are equal. So a bowl seen from one side is a planet seen from the other.",
        doc: "curved-spaces.md#a-world-inside-the-3-sphere",
      },
    },
    {
      caption: "Further still, and the planet gets small. It is only 7 m from here to its middle.",
      knobs: { rho: 0.85 },
      tween: 4,
      seconds: 7,
      look: [0.2, 0, 0],
    },
    {
      caption:
        "Now through your own eyes, in an emptier world. What fills the view ahead is the back of your own head: light has gone all the way round S³.",
      at: places.BACK_OF_HEAD,
      knobs: { rho: 0.72, view: "eye", crowd: 0, trees: 2, houses: 0 },
      seconds: 8,
      more: {
        concept: "Images the long way round",
        text: "Every straight line from your eye closes after 2πR, here 94 m, and ends at the back of your head. In all level directions only a tree could stand in the way. In a larger world the light would be older: you would see yourself as you were some time ago.",
        doc: "articles/projective-model.md#the-missing-half-and-the-back-of-your-head",
      },
    },
    {
      caption: "Drag the ρ slider yourself, or press F to take off and see the whole world.",
      at: "p1_0_0_0_1_1_0_0_0_0.35",
      knobs: { view: "third", crowd: 40, trees: 40, houses: 4 },
    },
  ],
};
