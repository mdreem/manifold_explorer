import type { Tour } from "../shell/case";

/**
 * Guided tours: each opens a world, then an autopilot flies or walks while captions explain
 * what is on screen. Any key, mouse move or touch hands the controls back.
 */
export const tours: readonly Tour[] = [
  {
    id: "round-s3",
    title: "Round the 3-sphere",
    blurb: "Fly straight ahead and come back to where you started.",
    caseId: "s3-flight",
    params: { scene: "dust", R: "10", speed: "6", trail: "1" },
    steps: [
      {
        caption:
          "This is S³: a finite space with no edge. Every straight line in it is a circle of length 2πR, here 63 m.",
        seconds: 5,
      },
      {
        caption:
          "We fly straight ahead, never turning, leaving a trail. The readout below counts the distance from the start.",
        seconds: 5.2,
        move: [0, 0, 1],
      },
      {
        caption:
          "Half way round: this is the antipode, as far from the start as S³ allows. Every direction now leads back.",
        seconds: 5.2,
        move: [0, 0, 1],
      },
      {
        caption:
          "Back where we started, without ever turning round. The trail ahead of you is the one we left behind.",
        seconds: 5,
      },
    ],
  },
  {
    id: "antipodal-lamp",
    title: "The antipodal lamp",
    blurb: "Light spreads out, then refocuses on the far side of S³.",
    caseId: "s3-flight",
    params: { scene: "lamp" },
    steps: [
      {
        caption:
          "A lamp sits at your antipode, πR away. Every direction you look in leads to it, so its light reaches you from all round the sky.",
        seconds: 6,
        look: [0.35, 0, 0],
      },
      {
        caption:
          "A lamp's light spreads over spheres of area 4πR² sin²d: they grow, then shrink again, so the light refocuses at the far point.",
        seconds: 6,
        move: [0, 0, 1],
        boost: true,
      },
      {
        caption:
          "Closer to the lamp, the rocks are lit from one side, as you would expect. Fly on: the lamp passes, and you head home.",
        seconds: 6,
        move: [0, 0, 1],
        boost: true,
      },
    ],
  },
  {
    id: "bowl-flat-planet",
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
      },
      {
        caption:
          "At ρ = πR/2 the sphere is a great sphere: geodesics on it are geodesics of S³, so the ground looks flat to the horizon.",
        seconds: 6,
        knobs: { rho: 0.5 },
        look: [0.25, 0, 0],
      },
      {
        caption:
          "Past πR/2 the same wall is the outside of a planet around the antipode: now it curves away from you.",
        seconds: 6,
        knobs: { rho: 0.7 },
        look: [0.25, 0, 0],
      },
      {
        caption: "Drag the ρ slider yourself, or press F to take off and see the whole world.",
        seconds: 5,
      },
    ],
  },
  {
    id: "every-figure-is-you",
    title: "Every figure is you",
    blurb: "In a closed universe, light comes back to you through the glued walls.",
    caseId: "closed",
    params: { space: "three-torus" },
    steps: [
      {
        caption:
          "This universe is one cube whose opposite faces are glued. Light that leaves through a face comes back in through the other.",
        seconds: 6,
      },
      {
        caption:
          "So the space looks like an endless lattice of cubes, and the figure in each one is you, seen from further and further away.",
        seconds: 6,
        look: [0.3, 0, 0],
      },
      {
        caption:
          "Fly into a wall: you come back in through the opposite one. The readout counts the walls you cross.",
        seconds: 6,
        move: [0, 0, 1],
      },
      {
        caption:
          "Now try the half-turn space: every other copy is rotated, because the gluing twists.",
        seconds: 5,
        knobs: { space: "half-turn" },
      },
    ],
  },
  {
    id: "through-the-wormhole",
    title: "Through the wormhole",
    blurb: "Fly through a throat into another universe and look back.",
    caseId: "wormhole",
    params: { speed: "1.5" },
    steps: [
      {
        caption:
          "Ahead is a wormhole's throat. The disc you see through it is the other universe, with its warmer sky, lensed by the throat.",
        seconds: 6,
      },
      {
        caption: "We fly straight in.",
        seconds: 6,
        move: [0, 0, 1],
      },
      {
        caption:
          "We are through. Turning round, the universe we came from now shows as the disc in the throat.",
        seconds: 4,
        look: [Math.PI / 4, 0, 0],
      },
      {
        caption: "The map (M) shows where you are on the throat's embedding diagram.",
        seconds: 5,
      },
    ],
  },
];
