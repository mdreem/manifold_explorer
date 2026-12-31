import type { Tour } from "../../shell/case";

export const roundS3: Tour = {
  id: "round-s3",
  thumb: "tour-round-s3",
  title: "Round the 3-sphere",
  blurb: "Fly straight ahead and come back to where you started.",
  caseId: "s3-flight",
  params: { scene: "dust", R: "10", speed: "6", trail: "1" },
  steps: [
    {
      caption:
        "This is S³: a finite space with no edge. Every straight line in it is a circle of length 2πR, here 63 m.",
      more: {
        concept: "3-sphere",
        text: "The surface of the Earth is a 2-sphere: finite, without an edge, and with two directions to walk in. S³ has one direction more. It needs no larger space around it. That it is curved can be measured from within: the angles of a triangle add up to more than 180°.",
        doc: "curved-spaces.md",
      },
    },
    {
      caption:
        "We fly straight ahead, never turning, leaving a trail. The box at the top left shows our speed.",
      until: "antipode",
      move: [0, 0, 1],
      more: {
        concept: "Geodesic",
        text: "The straightest possible line in a curved space: you never steer, and still your way may close. On the Earth these are the great circles that planes follow. Light takes them too, so whatever you see lies straight ahead along one.",
        doc: "concepts.md#space",
      },
    },
    {
      caption:
        "Half way round: this is the antipode, as far from the start as S³ allows. Every direction now leads back.",
      until: "home",
      move: [0, 0, 1],
      more: {
        concept: "Antipode",
        text: "From the North Pole every way leads south, and all of them meet at the South Pole. In S³ all straight lines from one point meet again πR away, whichever way they set out. So something at your antipode is seen in every direction at once.",
        doc: "concepts.md#space",
      },
    },
    {
      caption:
        "Back where we started, without ever turning round. The trail ahead of you is the one we left behind.",
    },
    {
      caption:
        "Look at the sizes of the rocks. Up to a quarter of the way round, 16 m, they look smaller the further they are. Beyond that they look larger again.",
      seconds: 9,
      look: [0.15, 0, 0],
      more: {
        concept: "Angular size",
        text: "Something of size s at the distance d fills an angle of about s / (R sin(d/R)). In flat space it would be s / d, which only shrinks. The sine grows up to a quarter of the lap and then falls, because lines that spread out from your eye come together again on the far side.",
        doc: "curved-spaces.md#how-a-curved-space-is-drawn",
      },
    },
    {
      caption:
        "Now without the light that comes the long way round. Half of what you saw was second images: light runs both ways round each circle, so each rock is there twice.",
      knobs: { antipodal: false },
      seconds: 7,
      look: [0.15, 0, 0],
    },
    {
      caption:
        "With all of the light again. One of the things that it brings is the far side of whatever is behind you. Fly on yourself, and watch the distance from the start.",
      knobs: { antipodal: true },
    },
  ],
};

export const fillingS3: Tour = {
  id: "filling-s3",
  thumb: "tour-filling-s3",
  title: "What fits into S³",
  blurb: "Solids that leave gaps in flat space close up here, and circles fill space like threads.",
  caseId: "s3-flight",
  params: { scene: "600-cell", R: "10", speed: "3" },
  steps: [
    {
      caption:
        "S³ cut into 600 equal tetrahedra. The rods are their edges, and every one of them is a straight line.",
      seconds: 7,
      move: [0, 0, 0.5],
      more: {
        concept: "Regular polytope",
        text: "The five Platonic solids are the regular ways to cut up a sphere. One dimension higher there are six, and this is the 600-cell, the counterpart of the icosahedron. It has 120 corners, and 20 tetrahedra meet at each of them.",
        doc: "curved-spaces.md#the-3-sphere",
      },
    },
    {
      caption:
        "Five tetrahedra meet along every rod. In flat space five of them leave a thin gap of 7°. Here space is curved just enough to close it.",
      seconds: 9,
      look: [0.12, 0.03, 0],
      more: {
        concept: "Dihedral angle",
        text: "Two faces of a regular tetrahedron meet at 70.5° in flat space, and five times that is 353°. In S³ angles grow with the size of a solid. At exactly this size they are 72°, and five of them make a full turn. So the curvature fixes how large the pieces have to be.",
        doc: "concepts.md#space",
      },
    },
    {
      caption:
        "The same space cut into 120 dodecahedra, three round each edge. We are inside one of them.",
      knobs: { scene: "120-cell" },
      seconds: 9,
      move: [0, 0, 0.6],
      look: [0.05, 0, 0],
      more: {
        concept: "Duality",
        text: "Put a point in the middle of each of the 600 tetrahedra and join neighbours. You get the 120-cell: 600 corners and 120 rooms, instead of 120 corners and 600 rooms. In the same way the cube and the octahedron belong together.",
      },
    },
    {
      caption:
        "Now S³ filled with circles. Each is a straight line that has closed. No two of them touch, and any two are linked like the rings of a chain.",
      knobs: { scene: "hopf" },
      seconds: 10,
      move: [0, 0, 0.5],
      more: {
        concept: "Hopf fibration",
        text: "Exactly one circle goes through every point of S³. Give each circle a single point, and these points form an ordinary sphere. So S³ is a sphere with a circle at each point, yet not simply the two side by side, because the circles are linked. The same structure describes the states of an electron's spin.",
        doc: "curved-spaces.md#the-3-sphere",
      },
    },
    {
      caption:
        "Last, a torus that cuts S³ into two equal halves. The inside and the outside have the same shape: both are solid rings, linked with each other.",
      knobs: { scene: "clifford" },
      seconds: 9,
      look: [0.07, 0, 0],
      more: {
        concept: "Clifford torus",
        text: "It is as far from one circle in S³ as from another one that is linked with it. A torus in ordinary space is always stretched somewhere. This one is not: a sheet of paper could be rolled into it without a crease, because its own geometry is flat.",
        doc: "curved-spaces.md#the-3-sphere",
      },
    },
    {
      caption:
        "The bright line on it goes three times round one way and twice the other, so it is knotted: a trefoil. Change p and q in the panel to tie another one.",
    },
  ],
};

export const antipodalLamp: Tour = {
  id: "antipodal-lamp",
  thumb: "tour-antipodal-lamp",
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
      more: {
        concept: "Antipode",
        text: "All straight lines from the lamp meet again at the point opposite to it, and that is where you are. It is like a whispering gallery, where a whisper at one spot can be heard clearly at just one other.",
        doc: "concepts.md#space",
      },
    },
    {
      caption:
        "A lamp's light spreads over spheres of area 4πR² sin²(d/R): they grow, then shrink again, so the light refocuses at the far point.",
      seconds: 6,
      move: [0, 0, 1],
      more: {
        concept: "Inverse-square law",
        text: "In flat space a lamp gets four times fainter at twice the distance, because the same light covers four times the area. The law is really about the area of a sphere, and here that area is 4πR² sin²(d/R). Faintest is a quarter of the way round. Beyond that it gets brighter again.",
        doc: "curved-spaces.md#how-a-curved-space-is-drawn",
      },
    },
    {
      caption:
        "Closer to the lamp the rocks get brighter, on both sides: its light also comes the long way round and hits them from behind.",
      seconds: 6,
      move: [0, 0, 0.5],
    },
    {
      caption: "Fly on: through the lamp, and you head home. Everything you left is ahead of you.",
      until: "home",
      move: [0, 0, 1],
    },
    {
      caption: "Home again, and the light comes from all round once more.",
    },
  ],
};
